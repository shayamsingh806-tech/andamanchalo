-- =============================================================================
-- Phase 6: admin panel
--
-- 1. Lead status history: every status change is logged in lead_activities,
--    whoever makes it (admin screen, script or SQL).
-- 2. admin_search_insights(): top and zero-result queries for editors.
-- 3. admin_stale_content(): facts not verified in N months (or never).
-- 4. admin_list_staff() / admin_find_user(): the team screen (admins only;
--    roles are still changed through admin_set_role()).
-- 5. created_by / updated_by on editorial pages are stamped from the
--    signed-in editor, so the audit trail can't be spoofed by a client.
-- 6. Public settings the admin screen edits: the WhatsApp number and the
--    analytics IDs (empty until an admin fills them in; the site falls back
--    to the NEXT_PUBLIC_* environment values).
--
-- Everything else the panel does goes through the existing row-level
-- security: editors write content, redirects and media; admins write leads
-- and settings.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Lead status history
-- -----------------------------------------------------------------------------
create or replace function private.leads_log_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.lead_activities (lead_id, actor_id, kind, from_status, to_status)
  values (new.id, (select auth.uid()), 'status_change', old.status, new.status);
  return null;
end;
$$;
revoke all on function private.leads_log_status() from public;

create trigger leads_status_logged after update on public.leads
  for each row when (old.status is distinct from new.status)
  execute function private.leads_log_status();

-- -----------------------------------------------------------------------------
-- 2. Search insights
-- -----------------------------------------------------------------------------
-- Aggregates over search_logs (already anonymised: scrubbed queries, daily
-- salted session hashes). Invoker rights: the search_logs policy limits rows
-- to editors, and the explicit check gives a clear error to everyone else.
create or replace function public.admin_search_insights(p_days integer default 30, p_limit integer default 50)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_since timestamptz;
  v_limit integer;
  v_result jsonb;
begin
  if not private.has_any_role('{editor}') then
    raise exception 'Only editors can see search insights.' using errcode = 'PT403';
  end if;
  v_since := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 400));
  v_limit := least(greatest(coalesce(p_limit, 50), 1), 200);

  select jsonb_build_object(
    'since', v_since,
    'totals', (
      select jsonb_build_object(
        'searches', count(*),
        'sessions', count(distinct l.session_hash),
        'zero_results', count(*) filter (where l.zero_results),
        'clicks', count(*) filter (where l.clicked_entity_id is not null),
        'avg_latency_ms', round(avg(l.latency_ms)))
      from public.search_logs l where l.created_at >= v_since),
    'ai', coalesce((
      select jsonb_object_agg(a.ai_status, a.n)
      from (select l.ai_status, count(*) as n from public.search_logs l
            where l.created_at >= v_since group by l.ai_status) a), '{}'::jsonb),
    'top', coalesce((
      select jsonb_agg(t)
      from (select l.normalized_query as query, count(*) as searches,
                   count(distinct l.session_hash) as sessions,
                   round(avg(l.result_count), 1) as avg_results,
                   count(*) filter (where l.clicked_entity_id is not null) as clicks,
                   max(l.created_at) as last_seen
            from public.search_logs l where l.created_at >= v_since
            group by l.normalized_query
            order by count(*) desc, max(l.created_at) desc
            limit v_limit) t), '[]'::jsonb),
    'zero', coalesce((
      select jsonb_agg(z)
      from (select l.normalized_query as query, count(*) as searches,
                   count(distinct l.session_hash) as sessions, max(l.created_at) as last_seen
            from public.search_logs l where l.created_at >= v_since and l.zero_results
            group by l.normalized_query
            order by count(*) desc, max(l.created_at) desc
            limit v_limit) z), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(d order by d.day)
      from (select (l.created_at at time zone 'Asia/Kolkata')::date as day, count(*) as searches,
                   count(*) filter (where l.zero_results) as zero_results
            from public.search_logs l where l.created_at >= v_since
            group by 1) d), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Stale content report
-- -----------------------------------------------------------------------------
-- Fact blocks, FAQs and transfer routes that still need verification, were
-- never verified, or were last verified more than p_months ago. Map and
-- gallery blocks hold no facts and are left out.
create or replace function public.admin_stale_content(p_months integer default 6)
returns table (item_type text, item_id uuid, owner_type text, owner_id uuid, owner_name text,
               owner_status public.content_status, label text, verified_at timestamptz,
               needs_verification boolean, updated_at timestamptz)
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_cutoff timestamptz;
begin
  if not private.has_any_role('{editor}') then
    raise exception 'Only editors can see the stale content report.' using errcode = 'PT403';
  end if;
  v_cutoff := now() - make_interval(months => least(greatest(coalesce(p_months, 6), 1), 60));

  return query
    with owners as (
      select 'destination'::text as kind, d.id, d.name, d.status from public.destinations d
      union all select 'poi', p.id, p.name, p.status from public.pois p
      union all select 'guide', g.id, g.title, g.status from public.guides g
      union all select 'itinerary', t.id, t.title, t.status from public.itinerary_templates t
    ),
    items as (
      select 'block'::text as kind, b.id,
             case when b.destination_id is not null then 'destination'
                  when b.poi_id is not null then 'poi'
                  when b.guide_id is not null then 'guide'
                  else 'itinerary' end as owner_kind,
             coalesce(b.destination_id, b.poi_id, b.guide_id, b.itinerary_template_id) as owner,
             coalesce(b.heading, replace(b.block_type::text, '_', ' ')) as label,
             b.verified_at as verified, b.needs_verification as needs, b.updated_at as changed
      from public.content_blocks b
      where b.block_type not in ('map', 'gallery')
        and (b.needs_verification or b.verified_at is null or b.verified_at < v_cutoff)
      union all
      select 'faq', f.id,
             case when f.destination_id is not null then 'destination'
                  when f.poi_id is not null then 'poi'
                  when f.guide_id is not null then 'guide'
                  else 'itinerary' end,
             coalesce(f.destination_id, f.poi_id, f.guide_id, f.itinerary_template_id),
             f.question, f.verified_at, f.needs_verification, f.updated_at
      from public.faqs f
      where f.needs_verification or f.verified_at is null or f.verified_at < v_cutoff
    )
    select s.kind, s.id, s.o_kind, s.o_id, s.o_name, s.o_status, s.label, s.verified, s.needs, s.changed
    from (
      select i.kind, i.id, o.kind as o_kind, o.id as o_id, o.name as o_name, o.status as o_status,
             i.label, i.verified, i.needs, i.changed
      from items i join owners o on o.kind = i.owner_kind and o.id = i.owner
      union all
      select 'transfer', r.id, 'transfer', r.id, fd.name || ' to ' || td.name, r.status, r.mode::text,
             r.verified_at, r.needs_verification, r.updated_at
      from public.transfer_routes r
      join public.destinations fd on fd.id = r.from_destination_id
      join public.destinations td on td.id = r.to_destination_id
      where r.needs_verification or r.verified_at is null or r.verified_at < v_cutoff
    ) s
    -- Published pages first, then never-verified and oldest-verified facts.
    order by (s.o_status = 'published') desc, s.verified nulls first, s.o_name, s.label;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Team screen
-- -----------------------------------------------------------------------------
-- Staff accounts with their sign-in email (admins only; emails are personal
-- data, so this is a definer function rather than a policy on auth.users).
create or replace function public.admin_list_staff()
returns table (user_id uuid, email text, display_name text, roles public.app_role[])
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.has_any_role('{admin}') then
    raise exception 'Only admins can see the team.' using errcode = 'PT403';
  end if;
  return query
    select u.id, u.email::text, p.display_name, array_agg(r.role order by r.role)
    from public.user_roles r
    join auth.users u on u.id = r.user_id
    left join public.profiles p on p.id = u.id
    where r.role <> 'user'
    group by u.id, u.email, p.display_name
    order by min(u.email::text);
end;
$$;

-- One account by its exact sign-in email, to grant it a role.
create or replace function public.admin_find_user(p_email text)
returns table (user_id uuid, email text, display_name text, roles public.app_role[])
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.has_any_role('{admin}') then
    raise exception 'Only admins can look up accounts.' using errcode = 'PT403';
  end if;
  return query
    select u.id, u.email::text, p.display_name,
           coalesce((select array_agg(r.role order by r.role) from public.user_roles r where r.user_id = u.id),
                    '{}'::public.app_role[])
    from auth.users u
    left join public.profiles p on p.id = u.id
    where lower(u.email::text) = lower(trim(p_email))
    limit 1;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Who created and last edited each page
-- -----------------------------------------------------------------------------
create or replace function private.stamp_editor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- auth.uid() is null for the service role and migrations: keep their value.
  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
  else
    new.created_by := old.created_by;
  end if;
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  return new;
end;
$$;
revoke all on function private.stamp_editor() from public;

do $$
declare
  t text;
begin
  foreach t in array array['destinations', 'pois', 'guides', 'itinerary_templates'] loop
    execute format('create trigger %1$s_stamp_editor before insert or update on public.%1$I
                      for each row execute function private.stamp_editor()', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Settings edited in the admin panel (never overwrites an admin's value)
-- -----------------------------------------------------------------------------
insert into public.site_settings (key, value, is_public) values
  ('whatsapp', '{"number": null}', true),
  ('analytics', '{"ga4_id": null, "clarity_id": null}', true)
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- EXECUTE grants (Supabase grants EXECUTE on new functions to the API roles)
-- -----------------------------------------------------------------------------
revoke all on function public.admin_search_insights(integer, integer) from public, anon;
revoke all on function public.admin_stale_content(integer) from public, anon;
revoke all on function public.admin_list_staff() from public, anon;
revoke all on function public.admin_find_user(text) from public, anon;
grant execute on function public.admin_search_insights(integer, integer) to authenticated;
grant execute on function public.admin_stale_content(integer) to authenticated;
grant execute on function public.admin_list_staff() to authenticated;
grant execute on function public.admin_find_user(text) to authenticated;
