-- =============================================================================
-- 0009 · Triggers and RPCs
-- =============================================================================
-- Two kinds of trigger functions:
--   * invoker functions that check `current_user = 'authenticated'` to apply
--     rules only to direct API writes by signed-in users. SECURITY DEFINER RPCs
--     run as the function owner, so they are not affected;
--   * SECURITY DEFINER functions that maintain derived data users cannot write
--     (counters, aggregates, queues, redirects, audit log).
-- Custom SQLSTATEs 'PTxxx' make PostgREST answer with HTTP status xxx.

-- ---------------------------------------------------------------------------
-- URL paths (must match the Next.js routes in app/)
-- ---------------------------------------------------------------------------
create or replace function private.destination_path(p_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  with recursive chain as (
    select d.id, d.parent_id, d.slug::text as slug, 0 as depth
    from public.destinations d where d.id = p_id
    union all
    select d.id, d.parent_id, d.slug::text, c.depth + 1
    from public.destinations d join chain c on d.id = c.parent_id
    where c.depth < 5
  )
  select '/destinations/' || string_agg(slug, '/' order by depth desc) from chain;
$$;

create or replace function private.poi_path(p_kind public.poi_kind, p_destination_id uuid, p_slug text)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_kind = 'attraction' then '/attractions/' || p_slug
    else '/things-to-do/' || (select d.slug from public.destinations d where d.id = p_destination_id) || '/' || p_slug
  end;
$$;

-- Add an automatic 301 and collapse chains so every old URL needs one hop.
create or replace function private.add_redirect(p_from text, p_to text, p_prefix boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_from = p_to then
    return;
  end if;
  -- The new path is live again: drop anything redirecting away from it.
  delete from public.redirects where from_path = p_to;
  -- Drop redirects that would become self-loops after the collapse below.
  delete from public.redirects
   where left(to_path, length(p_from) + 1) = p_from || '/'
     and from_path = p_to || substr(to_path, length(p_from) + 1);
  -- Collapse: whatever pointed at the old path (or below it) now points at the new one.
  update public.redirects set to_path = p_to where to_path = p_from;
  update public.redirects set to_path = p_to || substr(to_path, length(p_from) + 1)
   where left(to_path, length(p_from) + 1) = p_from || '/';
  insert into public.redirects (from_path, to_path, match_prefix, auto_created)
  values (p_from, p_to, p_prefix, true)
  on conflict (from_path) do update
    set to_path = excluded.to_path, match_prefix = excluded.match_prefix, auto_created = true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Embedding queue
-- ---------------------------------------------------------------------------
create or replace function private.enqueue_embedding(p_type public.search_entity, p_id uuid,
                                                     p_action text, p_run_after timestamptz default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.embedding_jobs (entity_type, entity_id, action, run_after)
  values (p_type, p_id, p_action, greatest(coalesce(p_run_after, now()), now()))
  on conflict (entity_type, entity_id) where status = 'pending'
  do update set action = excluded.action, run_after = excluded.run_after, attempts = 0, last_error = null;
$$;

-- Generic: TG_ARGV[0] = search_entity. Public = status 'published' (editorial)
-- or 'approved' (stories). Becoming non-public enqueues a delete.
create or replace function private.content_enqueue_embedding()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type public.search_entity := tg_argv[0]::public.search_entity;
  v_was_public boolean := false;
  v_is_public boolean := false;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_was_public := (to_jsonb(old) ->> 'status') in ('published', 'approved');
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_is_public := (to_jsonb(new) ->> 'status') in ('published', 'approved');
  end if;
  if v_is_public then
    perform private.enqueue_embedding(v_type, new.id, 'upsert', (to_jsonb(new) ->> 'published_at')::timestamptz);
  elsif v_was_public then
    perform private.enqueue_embedding(v_type, old.id, 'delete');
  end if;
  return null;
end;
$$;

create trigger destinations_enqueue_embedding after insert or update or delete on public.destinations
  for each row execute function private.content_enqueue_embedding('destination');
create trigger pois_enqueue_embedding after insert or update or delete on public.pois
  for each row execute function private.content_enqueue_embedding('poi');
create trigger guides_enqueue_embedding after insert or update or delete on public.guides
  for each row execute function private.content_enqueue_embedding('guide');
create trigger itinerary_templates_enqueue_embedding after insert or update or delete on public.itinerary_templates
  for each row execute function private.content_enqueue_embedding('itinerary_template');
create trigger stories_enqueue_embedding after insert or update or delete on public.stories
  for each row execute function private.content_enqueue_embedding('story');

-- ---------------------------------------------------------------------------
-- Slug / parent changes -> 301s (+ re-index descendants whose URLs changed)
-- ---------------------------------------------------------------------------
create or replace function private.destinations_path_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_path text;
  v_job record;
begin
  if new.slug = old.slug and new.parent_id is not distinct from old.parent_id then
    return null;
  end if;

  if old.status = 'published' and old.published_at <= now() then
    v_old_path := case when old.parent_id is null then '/destinations/' || old.slug
                       else private.destination_path(old.parent_id) || '/' || old.slug end;
    -- prefix redirect: also covers every page below this destination
    perform private.add_redirect(v_old_path, private.destination_path(new.id), true);
    if old.kind = 'place' and new.kind = 'place' and new.slug <> old.slug then
      perform private.add_redirect('/things-to-do/' || old.slug, '/things-to-do/' || new.slug, true);
    end if;
  end if;

  -- Descendant URLs changed: re-index published descendants and their POIs.
  for v_job in
    with recursive sub as (
      select id from public.destinations where id = new.id
      union all
      select d.id from public.destinations d join sub on d.parent_id = sub.id
    )
    select 'destination'::public.search_entity as entity_type, d.id
      from public.destinations d join sub on sub.id = d.id
     where d.id <> new.id and d.status = 'published'
    union all
    select 'poi'::public.search_entity, p.id
      from public.pois p join sub on sub.id = p.destination_id
     where p.status = 'published'
  loop
    perform private.enqueue_embedding(v_job.entity_type, v_job.id, 'upsert');
  end loop;
  return null;
end;
$$;
create trigger destinations_path_changed after update of slug, parent_id on public.destinations
  for each row execute function private.destinations_path_changed();

create or replace function private.pois_path_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'published' and old.published_at <= now() then
    perform private.add_redirect(private.poi_path(old.kind, old.destination_id, old.slug),
                                 private.poi_path(new.kind, new.destination_id, new.slug),
                                 false);
  end if;
  return null;
end;
$$;
create trigger pois_path_changed after update of slug, kind, destination_id on public.pois
  for each row execute function private.pois_path_changed();

-- TG_ARGV[0] = route prefix, e.g. '/guides/'
create or replace function private.simple_path_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.slug is distinct from old.slug and old.status = 'published' and old.published_at <= now() then
    perform private.add_redirect(tg_argv[0] || old.slug, tg_argv[0] || new.slug, false);
  end if;
  return null;
end;
$$;
create trigger guides_path_changed after update of slug on public.guides
  for each row execute function private.simple_path_changed('/guides/');
create trigger itinerary_templates_path_changed after update of slug on public.itinerary_templates
  for each row execute function private.simple_path_changed('/itineraries/');

-- ---------------------------------------------------------------------------
-- UGC: bans and daily quotas (direct API writes by signed-in users only)
-- ---------------------------------------------------------------------------
create or replace function private.recent_count(p_table text, p_owner_col text, p_owner uuid, p_since timestamptz)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if p_table not in ('reviews', 'stories', 'content_reports', 'review_votes', 'trips', 'media')
     or p_owner_col not in ('user_id', 'reporter_id', 'owner_id', 'uploaded_by') then
    raise exception 'recent_count: table/column not allowed';
  end if;
  execute format('select count(*) from public.%I where %I = $1 and created_at > $2', p_table, p_owner_col)
    into n using p_owner, p_since;
  return n;
end;
$$;

-- TG_ARGV[0] = owner column, TG_ARGV[1] = max inserts per rolling 24 h.
create or replace function private.enforce_ugc_limits()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then
    return new;  -- service role / definer code paths are trusted
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and is_banned) then
    raise exception 'This account is suspended.' using errcode = 'PT403';
  end if;
  if not private.has_any_role('{moderator,editor}')
     and private.recent_count(tg_table_name, tg_argv[0], (select auth.uid()), now() - interval '1 day')
         >= tg_argv[1]::integer then
    raise exception 'Daily limit reached. Please try again tomorrow.' using errcode = 'PT429';
  end if;
  return new;
end;
$$;
create trigger reviews_limits before insert on public.reviews
  for each row execute function private.enforce_ugc_limits('user_id', '10');
create trigger stories_limits before insert on public.stories
  for each row execute function private.enforce_ugc_limits('user_id', '3');
create trigger content_reports_limits before insert on public.content_reports
  for each row execute function private.enforce_ugc_limits('reporter_id', '20');
create trigger review_votes_limits before insert on public.review_votes
  for each row execute function private.enforce_ugc_limits('user_id', '100');
create trigger trips_limits before insert on public.trips
  for each row execute function private.enforce_ugc_limits('owner_id', '50');
create trigger media_limits before insert on public.media
  for each row execute function private.enforce_ugc_limits('uploaded_by', '60');

-- ---------------------------------------------------------------------------
-- Reviews: validation, re-moderation on edit, aggregates, counters
-- ---------------------------------------------------------------------------
create or replace function private.reviews_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;

  if new.visited_month > date_trunc('month', now())::date or new.visited_month < date '2000-01-01' then
    raise exception 'visited_month must be a past or current month' using errcode = 'check_violation';
  end if;

  if tg_op = 'INSERT' then
    if new.target_type = 'poi' and not exists (
         select 1 from public.pois p
         where p.id = new.poi_id and p.status = 'published' and p.published_at <= now()) then
      raise exception 'You can only review published places and activities.' using errcode = 'PT422';
    end if;
    if new.target_type = 'destination' and not exists (
         select 1 from public.destinations d
         where d.id = new.destination_id and d.status = 'published' and d.published_at <= now()) then
      raise exception 'You can only review published destinations.' using errcode = 'PT422';
    end if;
  else
    if old.status = 'removed' then
      raise exception 'This review was removed by a moderator and cannot be edited.' using errcode = 'PT403';
    end if;
    -- Any content edit sends the review back to the moderation queue.
    if (new.rating, new.rating_value, new.rating_experience, new.rating_safety, new.rating_staff,
        new.rating_cleanliness, new.title, new.body, new.tips, new.visited_month, new.traveller_type)
       is distinct from
       (old.rating, old.rating_value, old.rating_experience, old.rating_safety, old.rating_staff,
        old.rating_cleanliness, old.title, old.body, old.tips, old.visited_month, old.traveller_type) then
      new.status := 'pending';
      new.edited_at := now();
      new.moderated_by := null;
      new.moderated_at := null;
      new.rejection_reason := null;
    end if;
  end if;
  return new;
end;
$$;
create trigger reviews_before_write before insert or update on public.reviews
  for each row execute function private.reviews_before_write();

create or replace function private.refresh_rating_aggregate(p_type public.review_target,
                                                            p_destination_id uuid, p_poi_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := case p_type when 'poi' then 'poi:' || p_poi_id
                            when 'destination' then 'destination:' || p_destination_id
                            else 'company' end;
  v_best_month smallint;
  v_best_n integer;
begin
  if not exists (select 1 from public.reviews r
                 where r.status = 'approved' and r.target_type = p_type
                   and r.poi_id is not distinct from p_poi_id
                   and r.destination_id is not distinct from p_destination_id) then
    delete from public.rating_aggregates where target_key = v_key;
    return;
  end if;

  -- Month with the most 4-5 star reviews (ties -> earlier month).
  select extract(month from r.visited_month)::smallint, count(*)
    into v_best_month, v_best_n
  from public.reviews r
  where r.status = 'approved' and r.target_type = p_type and r.rating >= 4
    and r.poi_id is not distinct from p_poi_id and r.destination_id is not distinct from p_destination_id
  group by 1
  order by 2 desc, 1 asc
  limit 1;

  insert into public.rating_aggregates as ra (
    target_key, target_type, destination_id, poi_id, review_count, verified_count, rating_avg,
    dist_1, dist_2, dist_3, dist_4, dist_5, recommend_pct, aspect_avgs, best_month, best_month_n, updated_at)
  select v_key, p_type, p_destination_id, p_poi_id,
         count(*), count(*) filter (where r.verification <> 'none'), round(avg(r.rating), 2),
         count(*) filter (where r.rating = 1), count(*) filter (where r.rating = 2),
         count(*) filter (where r.rating = 3), count(*) filter (where r.rating = 4),
         count(*) filter (where r.rating = 5),
         round(100.0 * count(*) filter (where r.rating >= 4) / count(*), 2),
         jsonb_strip_nulls(jsonb_build_object(
           'value', round(avg(r.rating_value), 1),
           'experience', round(avg(r.rating_experience), 1),
           'safety', round(avg(r.rating_safety), 1),
           'staff', round(avg(r.rating_staff), 1),
           'cleanliness', round(avg(r.rating_cleanliness), 1))),
         v_best_month, v_best_n, now()
  from public.reviews r
  where r.status = 'approved' and r.target_type = p_type
    and r.poi_id is not distinct from p_poi_id and r.destination_id is not distinct from p_destination_id
  on conflict (target_key) do update set
    review_count = excluded.review_count, verified_count = excluded.verified_count,
    rating_avg = excluded.rating_avg, dist_1 = excluded.dist_1, dist_2 = excluded.dist_2,
    dist_3 = excluded.dist_3, dist_4 = excluded.dist_4, dist_5 = excluded.dist_5,
    recommend_pct = excluded.recommend_pct, aspect_avgs = excluded.aspect_avgs,
    best_month = excluded.best_month, best_month_n = excluded.best_month_n, updated_at = now();
end;
$$;

create or replace function private.reviews_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'approved' then
      perform private.refresh_rating_aggregate(new.target_type, new.destination_id, new.poi_id);
    end if;
  elsif tg_op = 'DELETE' then
    perform private.refresh_rating_aggregate(old.target_type, old.destination_id, old.poi_id);
  else
    perform private.refresh_rating_aggregate(old.target_type, old.destination_id, old.poi_id);
    if (new.target_type, new.destination_id, new.poi_id) is distinct from
       (old.target_type, old.destination_id, old.poi_id) then
      perform private.refresh_rating_aggregate(new.target_type, new.destination_id, new.poi_id);
    end if;
  end if;
  return null;
end;
$$;
create trigger reviews_after_change
  after insert or delete or update of status, rating, rating_value, rating_experience, rating_safety,
    rating_staff, rating_cleanliness, verification, visited_month, target_type, destination_id, poi_id
  on public.reviews
  for each row execute function private.reviews_after_change();

create or replace function private.review_votes_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_review uuid;
begin
  if tg_op = 'DELETE' then v_review := old.review_id; else v_review := new.review_id; end if;
  update public.reviews
     set helpful_count = (select count(*) from public.review_votes v where v.review_id = v_review)
   where id = v_review;
  return null;
end;
$$;
create trigger review_votes_after_change after insert or delete on public.review_votes
  for each row execute function private.review_votes_after_change();

create or replace function private.content_reports_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.review_id is not null then
    update public.reviews set report_count = report_count + 1 where id = new.review_id;
  else
    update public.stories set report_count = report_count + 1 where id = new.story_id;
  end if;
  return null;
end;
$$;
create trigger content_reports_after_insert after insert on public.content_reports
  for each row execute function private.content_reports_after_insert();

-- ---------------------------------------------------------------------------
-- Stories: slug, re-moderation on edit
-- ---------------------------------------------------------------------------
create or replace function private.stories_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.slug is null then
    new.slug := private.slugify(new.title, 60) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  end if;
  if tg_op = 'UPDATE' and current_user = 'authenticated' then
    if old.status = 'removed' then
      raise exception 'This story was removed by a moderator and cannot be edited.' using errcode = 'PT403';
    end if;
    if (new.title, new.excerpt, new.cover_media_id, new.body, new.trip_start, new.trip_end, new.trip_id)
       is distinct from
       (old.title, old.excerpt, old.cover_media_id, old.body, old.trip_start, old.trip_end, old.trip_id) then
      new.status := 'pending';
      new.edited_at := now();
      new.moderated_by := null;
      new.moderated_at := null;
      new.rejection_reason := null;
    end if;
  end if;
  return new;
end;
$$;
create trigger stories_before_write before insert or update on public.stories
  for each row execute function private.stories_before_write();

-- Photo limits per review/story.
create or replace function private.media_attachments_limits()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.review_id is not null
     and (select count(*) from public.media_attachments a where a.review_id = new.review_id) >= 6 then
    raise exception 'A review can have at most 6 photos.' using errcode = 'PT422';
  end if;
  if new.story_id is not null
     and (select count(*) from public.media_attachments a where a.story_id = new.story_id) >= 30 then
    raise exception 'A story can have at most 30 photos.' using errcode = 'PT422';
  end if;
  return new;
end;
$$;
create trigger media_attachments_limits before insert on public.media_attachments
  for each row execute function private.media_attachments_limits();

-- ---------------------------------------------------------------------------
-- Audit trail. TG_ARGV[0] = key column (default 'id').
-- ---------------------------------------------------------------------------
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_diff jsonb;
  v_key text := coalesce(tg_argv[0], 'id');
  v_big text[] := array['body', 'plan', 'inputs'];  -- logged as "changed", not copied
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, case when n.key = any (v_big) then '"(changed)"'::jsonb
                                        else jsonb_build_object('old', o.value, 'new', n.value) end)
      into v_diff
    from jsonb_each(v_new) n join jsonb_each(v_old) o using (key)
    where n.value is distinct from o.value and n.key not in ('updated_at');
    if v_diff is null then
      return null;  -- no real change
    end if;
  else
    v_diff := coalesce(v_new, v_old) - v_big;
  end if;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, diff)
  values ((select auth.uid()), lower(tg_op), tg_table_name, coalesce(v_new, v_old) ->> v_key, v_diff);
  return null;
end;
$$;

create trigger destinations_audit after insert or update or delete on public.destinations
  for each row execute function private.audit_row();
create trigger pois_audit after insert or update or delete on public.pois
  for each row execute function private.audit_row();
create trigger guides_audit after insert or update or delete on public.guides
  for each row execute function private.audit_row();
create trigger itinerary_templates_audit after insert or update or delete on public.itinerary_templates
  for each row execute function private.audit_row();
create trigger transfer_routes_audit after insert or update or delete on public.transfer_routes
  for each row execute function private.audit_row();
create trigger authors_audit after insert or update or delete on public.authors
  for each row execute function private.audit_row();
create trigger partners_audit after insert or update or delete on public.partners
  for each row execute function private.audit_row();
create trigger redirects_audit after insert or update or delete on public.redirects
  for each row execute function private.audit_row();
create trigger user_roles_audit after insert or update or delete on public.user_roles
  for each row execute function private.audit_row('user_id');
create trigger site_settings_audit after insert or update or delete on public.site_settings
  for each row execute function private.audit_row('key');

-- =============================================================================
-- RPCs (public schema = exposed through PostgREST). Each one checks the
-- caller's role itself and has explicit EXECUTE grants at the bottom.
-- =============================================================================

-- Shared trips: readable only with the exact share token; owner not exposed.
create or replace function public.get_shared_trip(p_share_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'inputs', t.inputs, 'plan', t.plan,
                            'plan_version', t.plan_version, 'updated_at', t.updated_at)
  from public.trips t
  where p_share_id ~ '^[A-Za-z0-9_-]{16}$' and t.is_shared and t.share_id = p_share_id;
$$;

create or replace function public.admin_set_role(p_user_id uuid, p_role public.app_role, p_grant boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_any_role('{admin}') then
    raise exception 'Only admins can change roles.' using errcode = 'PT403';
  end if;
  if p_role = 'user' then
    raise exception 'The base user role cannot be changed.' using errcode = 'PT422';
  end if;
  if not p_grant and p_role = 'admin' and p_user_id = (select auth.uid()) then
    raise exception 'You cannot remove your own admin role.' using errcode = 'PT422';
  end if;
  if p_grant then
    insert into public.user_roles (user_id, role, granted_by)
    values (p_user_id, p_role, (select auth.uid()))
    on conflict (user_id, role) do nothing;
  else
    delete from public.user_roles where user_id = p_user_id and role = p_role;
  end if;
end;
$$;

create or replace function public.moderate_review(p_review_id uuid, p_decision public.moderation_status,
                                                  p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if not private.has_any_role('{moderator}') then
    raise exception 'Only moderators can moderate reviews.' using errcode = 'PT403';
  end if;
  if p_decision = 'pending' then
    raise exception 'Decision must be approved, rejected or removed.' using errcode = 'PT422';
  end if;
  if p_decision in ('rejected', 'removed') and coalesce(btrim(p_reason), '') = '' then
    raise exception 'A reason is required when rejecting or removing.' using errcode = 'PT422';
  end if;

  select user_id into v_owner from public.reviews where id = p_review_id for update;
  if not found then
    raise exception 'Review not found.' using errcode = 'PT404';
  end if;
  if v_owner = (select auth.uid()) then
    raise exception 'You cannot moderate your own review.' using errcode = 'PT403';
  end if;

  update public.reviews
     set status = p_decision,
         rejection_reason = case when p_decision = 'approved' then null else p_reason end,
         moderated_by = (select auth.uid()),
         moderated_at = now(),
         published_at = case when p_decision = 'approved' then coalesce(published_at, now()) else published_at end
   where id = p_review_id;

  if p_decision in ('rejected', 'removed') then
    update public.content_reports
       set status = 'actioned', handled_by = (select auth.uid()), handled_at = now()
     where review_id = p_review_id and status = 'open';
  end if;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, diff)
  values ((select auth.uid()), 'moderate', 'reviews', p_review_id::text,
          jsonb_build_object('decision', p_decision, 'reason', p_reason));
  return jsonb_build_object('id', p_review_id, 'status', p_decision);
end;
$$;

create or replace function public.moderate_story(p_story_id uuid, p_decision public.moderation_status,
                                                 p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if not private.has_any_role('{moderator}') then
    raise exception 'Only moderators can moderate stories.' using errcode = 'PT403';
  end if;
  if p_decision = 'pending' then
    raise exception 'Decision must be approved, rejected or removed.' using errcode = 'PT422';
  end if;
  if p_decision in ('rejected', 'removed') and coalesce(btrim(p_reason), '') = '' then
    raise exception 'A reason is required when rejecting or removing.' using errcode = 'PT422';
  end if;

  select user_id into v_owner from public.stories where id = p_story_id for update;
  if not found then
    raise exception 'Story not found.' using errcode = 'PT404';
  end if;
  if v_owner = (select auth.uid()) then
    raise exception 'You cannot moderate your own story.' using errcode = 'PT403';
  end if;

  update public.stories
     set status = p_decision,
         rejection_reason = case when p_decision = 'approved' then null else p_reason end,
         moderated_by = (select auth.uid()),
         moderated_at = now(),
         published_at = case when p_decision = 'approved' then coalesce(published_at, now()) else published_at end
   where id = p_story_id;

  if p_decision in ('rejected', 'removed') then
    update public.content_reports
       set status = 'actioned', handled_by = (select auth.uid()), handled_at = now()
     where story_id = p_story_id and status = 'open';
  end if;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, diff)
  values ((select auth.uid()), 'moderate', 'stories', p_story_id::text,
          jsonb_build_object('decision', p_decision, 'reason', p_reason));
  return jsonb_build_object('id', p_story_id, 'status', p_decision);
end;
$$;

create or replace function public.respond_to_review(p_review_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_any_role('{editor}') then
    raise exception 'Only editors can respond to reviews.' using errcode = 'PT403';
  end if;
  if not exists (select 1 from public.reviews where id = p_review_id and status = 'approved') then
    raise exception 'Only approved reviews can receive a response.' using errcode = 'PT422';
  end if;
  insert into public.review_responses (review_id, responder_id, body)
  values (p_review_id, (select auth.uid()), btrim(p_body))
  on conflict (review_id) do update set body = excluded.body, responder_id = excluded.responder_id;
end;
$$;

create or replace function public.set_review_verification(p_review_id uuid, p_kind public.review_verification,
                                                          p_note text default null,
                                                          p_lead_id uuid default null,
                                                          p_booking_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_any_role('{admin}') then
    raise exception 'Only admins can verify reviews.' using errcode = 'PT403';
  end if;
  if p_kind = 'manual' and coalesce(btrim(p_note), '') = '' then
    raise exception 'Manual verification needs a note.' using errcode = 'PT422';
  end if;
  update public.reviews
     set verification = p_kind,
         verification_note = p_note,
         verified_lead_id = case when p_kind = 'lead_match' then p_lead_id end,
         verified_booking_id = case when p_kind = 'booking_match' then p_booking_id end,
         verified_by = case when p_kind = 'none' then null else (select auth.uid()) end
   where id = p_review_id;
  if not found then
    raise exception 'Review not found.' using errcode = 'PT404';
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, diff)
  values ((select auth.uid()), 'verify', 'reviews', p_review_id::text,
          jsonb_build_object('verification', p_kind, 'note', p_note));
end;
$$;

-- Fixed-window rate limiter (fallback when Upstash isn't configured). Service role only.
create or replace function public.rate_limit_hit(p_key text, p_max integer, p_window_seconds integer)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  insert into public.rate_limits as rl (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = rl.count + 1
  returning rl.count into v_count;
  return query select v_count <= p_max, greatest(p_max - v_count, 0),
                      v_window + make_interval(secs => p_window_seconds);
end;
$$;

-- Worker claims a batch of embedding jobs. Service role only.
create or replace function public.claim_embedding_jobs(p_batch integer default 20)
returns setof public.embedding_jobs
language sql
security definer
set search_path = ''
as $$
  update public.embedding_jobs j
     set status = 'processing', attempts = j.attempts + 1
   where j.id in (select id from public.embedding_jobs
                  where status = 'pending' and run_after <= now()
                  order by run_after, id
                  limit least(greatest(p_batch, 1), 100)
                  for update skip locked)
  returning j.*;
$$;

-- DPDP/GDPR data export for the signed-in user (internal moderation fields excluded).
create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_internal text[] := array['ip_hash', 'ua_hash', 'ai_screen', 'ai_risk', 'ai_flags', 'moderated_by', 'verified_by'];
begin
  if v_uid is null then
    raise exception 'Sign in to export your data.' using errcode = 'PT401';
  end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v_uid),
    'private_profile', (select to_jsonb(pp) - 'user_id' from public.profile_private pp where pp.user_id = v_uid),
    'roles', (select coalesce(jsonb_agg(ur.role), '[]'::jsonb) from public.user_roles ur where ur.user_id = v_uid),
    'reviews', (select coalesce(jsonb_agg(to_jsonb(r) - v_internal order by r.created_at), '[]'::jsonb)
                from public.reviews r where r.user_id = v_uid),
    'stories', (select coalesce(jsonb_agg(to_jsonb(s) - v_internal order by s.created_at), '[]'::jsonb)
                from public.stories s where s.user_id = v_uid),
    'trips', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]'::jsonb)
              from public.trips t where t.owner_id = v_uid),
    'helpful_votes', (select coalesce(jsonb_agg(jsonb_build_object('review_id', v.review_id, 'created_at', v.created_at)), '[]'::jsonb)
                      from public.review_votes v where v.user_id = v_uid),
    'reports_filed', (select coalesce(jsonb_agg(jsonb_build_object('review_id', c.review_id, 'story_id', c.story_id,
                                                                  'reason', c.reason, 'details', c.details,
                                                                  'status', c.status, 'created_at', c.created_at)), '[]'::jsonb)
                      from public.content_reports c where c.reporter_id = v_uid),
    'enquiries', (select coalesce(jsonb_agg(to_jsonb(l) - array['ip_hash', 'assigned_to', 'status'] order by l.created_at), '[]'::jsonb)
                  from public.leads l where l.user_id = v_uid),
    'uploads', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'bucket', m.bucket, 'path', m.path,
                                                            'alt_text', m.alt_text, 'created_at', m.created_at)), '[]'::jsonb)
                from public.media m where m.uploaded_by = v_uid)
  );
end;
$$;

-- Redirect lookup used when a content page misses: exact match first, then the
-- longest matching prefix redirect (keeping the rest of the path).
create or replace function public.resolve_redirect(p_path text)
returns table (to_path text, status_code smallint)
language sql
stable
set search_path = ''
as $$
  select case when r.match_prefix and r.from_path <> p_path
              then r.to_path || substr(p_path, length(r.from_path) + 1)
              else r.to_path end,
         r.status_code
  from public.redirects r
  where r.from_path = p_path
     or (r.match_prefix and left(p_path, length(r.from_path) + 1) = r.from_path || '/')
  order by (r.from_path = p_path) desc, length(r.from_path) desc
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- EXECUTE grants (Supabase grants EXECUTE on new public functions to the API
-- roles by default, so revoke first).
-- ---------------------------------------------------------------------------
revoke execute on function public.get_shared_trip(text) from public, anon, authenticated;
revoke execute on function public.admin_set_role(uuid, public.app_role, boolean) from public, anon, authenticated;
revoke execute on function public.moderate_review(uuid, public.moderation_status, text) from public, anon, authenticated;
revoke execute on function public.moderate_story(uuid, public.moderation_status, text) from public, anon, authenticated;
revoke execute on function public.respond_to_review(uuid, text) from public, anon, authenticated;
revoke execute on function public.set_review_verification(uuid, public.review_verification, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.claim_embedding_jobs(integer) from public, anon, authenticated;
revoke execute on function public.export_my_data() from public, anon, authenticated;
revoke execute on function public.resolve_redirect(text) from public, anon, authenticated;

grant execute on function public.get_shared_trip(text) to anon, authenticated;
grant execute on function public.resolve_redirect(text) to anon, authenticated;
grant execute on function public.admin_set_role(uuid, public.app_role, boolean) to authenticated;
grant execute on function public.moderate_review(uuid, public.moderation_status, text) to authenticated;
grant execute on function public.moderate_story(uuid, public.moderation_status, text) to authenticated;
grant execute on function public.respond_to_review(uuid, text) to authenticated;
grant execute on function public.set_review_verification(uuid, public.review_verification, text, uuid, uuid) to authenticated;
grant execute on function public.export_my_data() to authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
grant execute on function public.claim_embedding_jobs(integer) to service_role;
