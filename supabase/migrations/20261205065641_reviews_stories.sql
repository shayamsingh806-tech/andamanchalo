-- =============================================================================
-- Phase 5: reviews and traveller stories
--
-- 1. Moderation internals (AI screen, abuse hashes, verification notes) are no
--    longer readable through the API. Moderators read them with
--    ugc_moderation_info(); the public reads only the columns pages need.
-- 2. Author foreign keys to profiles, so the API can embed the author.
-- 3. Automatic "Verified traveller": a review is verified when its author has
--    a confirmed/completed booking or a won lead (same account or email).
-- 4. Contributor badges and trust level, recomputed when content changes;
--    the rating aggregate now also refreshes when an edit sends a review back
--    to pending (its trigger listed columns, which a BEFORE trigger's change
--    doesn't satisfy).
-- 5. similar_ugc(): duplicate-text check for the pre-screen and the queue.
-- 6. get_story_trip(): the shared itinerary linked from a published story.
-- 7. A photo added to a published or rejected post sends it back to moderation.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Column-level read access
-- -----------------------------------------------------------------------------
-- Postgres checks column privileges, so `select *` on these tables now fails
-- for anon/authenticated: always list columns. rejection_reason stays readable
-- (owners see why; it is null on approved rows).
revoke select on public.reviews from anon, authenticated;
grant select (id, user_id, target_type, destination_id, poi_id, rating, rating_value, rating_experience,
              rating_safety, rating_staff, rating_cleanliness, title, body, tips, visited_month,
              traveller_type, status, rejection_reason, verification, helpful_count, report_count,
              published_at, edited_at, created_at, updated_at)
  on public.reviews to anon, authenticated;

revoke select on public.stories from anon, authenticated;
grant select (id, user_id, slug, title, excerpt, cover_media_id, body, trip_start, trip_end, trip_id,
              status, rejection_reason, report_count, seo_title, seo_description, published_at,
              edited_at, created_at, updated_at)
  on public.stories to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Author relationships (profiles.id = auth.users.id, one row per user)
-- -----------------------------------------------------------------------------
alter table public.reviews
  add constraint reviews_author_fkey foreign key (user_id) references public.profiles (id) on delete cascade;
alter table public.stories
  add constraint stories_author_fkey foreign key (user_id) references public.profiles (id) on delete cascade;
alter table public.user_badges
  add constraint user_badges_profile_fkey foreign key (user_id) references public.profiles (id) on delete cascade;

create index stories_published_idx on public.stories (published_at desc) where status = 'approved';
create index reviews_user_status_idx on public.reviews (user_id, status);

-- -----------------------------------------------------------------------------
-- 3. Automatic verification
-- -----------------------------------------------------------------------------
-- Marks every unverified review by the user as verified when we have a real
-- trip with them: a confirmed/completed booking first, else a won lead made
-- from their account or their sign-in email. Admins can still set or clear
-- verification by hand (set_review_verification); a later automatic pass
-- only touches reviews that are still 'none'.
create or replace function private.verify_reviews_for_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking uuid;
  v_lead uuid;
begin
  if p_user_id is null
     or not exists (select 1 from public.reviews where user_id = p_user_id and verification = 'none') then
    return;
  end if;

  select b.id into v_booking
  from public.bookings b
  where b.user_id = p_user_id and b.status in ('confirmed', 'completed')
  order by b.created_at
  limit 1;
  if v_booking is not null then
    update public.reviews
       set verification = 'booking_match', verified_booking_id = v_booking,
           verification_note = 'Automatic: matched a confirmed booking.'
     where user_id = p_user_id and verification = 'none';
    return;
  end if;

  select l.id into v_lead
  from public.leads l
  where l.status = 'won' and l.anonymised_at is null
    and (l.user_id = p_user_id
         or lower(l.email::text) = (select lower(u.email::text) from auth.users u where u.id = p_user_id))
  order by l.created_at
  limit 1;
  if v_lead is not null then
    update public.reviews
       set verification = 'lead_match', verified_lead_id = v_lead,
           verification_note = 'Automatic: matched a trip we arranged.'
     where user_id = p_user_id and verification = 'none';
  end if;
end;
$$;
revoke all on function private.verify_reviews_for_user(uuid) from public;

create or replace function private.reviews_auto_verify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.verify_reviews_for_user(new.user_id);
  return null;
end;
$$;
create trigger reviews_auto_verify after insert on public.reviews
  for each row execute function private.reviews_auto_verify();

create or replace function private.leads_auto_verify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'won' and new.anonymised_at is null then
    perform private.verify_reviews_for_user(new.user_id);
    perform private.verify_reviews_for_user(u.id)
    from auth.users u
    where lower(u.email::text) = lower(new.email::text) and u.id is distinct from new.user_id;
  end if;
  return null;
end;
$$;
create trigger leads_auto_verify after insert or update of status, user_id, email on public.leads
  for each row execute function private.leads_auto_verify();

create or replace function private.bookings_auto_verify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('confirmed', 'completed') then
    perform private.verify_reviews_for_user(new.user_id);
  end if;
  return null;
end;
$$;
create trigger bookings_auto_verify after insert or update of status, user_id on public.bookings
  for each row execute function private.bookings_auto_verify();

-- -----------------------------------------------------------------------------
-- 4. Contributor badges and trust level
-- -----------------------------------------------------------------------------
-- top_contributor: 10 or more published reviews and stories.
-- verified_traveller: at least one published, verified review.
-- Both follow the content (removed when it no longer qualifies). local_expert
-- and early_member are awarded by hand and never touched here.
-- trust_level rises by one per published item, up to 5; admins set anything
-- above that, and lower it, by hand. Auto-approval (off by default) reads it.
create or replace function private.refresh_contributor(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reviews integer;
  v_stories integer;
  v_verified boolean;
  v_trust smallint;
begin
  if p_user_id is null or not exists (select 1 from public.profiles where id = p_user_id) then
    return;
  end if;

  select count(*), coalesce(bool_or(verification <> 'none'), false)
    into v_reviews, v_verified
  from public.reviews where user_id = p_user_id and status = 'approved';
  select count(*) into v_stories from public.stories where user_id = p_user_id and status = 'approved';

  if v_reviews + v_stories >= 10 then
    insert into public.user_badges (user_id, badge) values (p_user_id, 'top_contributor') on conflict do nothing;
  else
    delete from public.user_badges where user_id = p_user_id and badge = 'top_contributor';
  end if;

  if v_verified then
    insert into public.user_badges (user_id, badge) values (p_user_id, 'verified_traveller') on conflict do nothing;
  else
    delete from public.user_badges where user_id = p_user_id and badge = 'verified_traveller';
  end if;

  v_trust := least(5, v_reviews + v_stories);
  update public.profiles set trust_level = v_trust where id = p_user_id and trust_level < v_trust;
end;
$$;
revoke all on function private.refresh_contributor(uuid) from public;

create or replace function private.ugc_contributor_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.refresh_contributor(old.user_id);
  else
    perform private.refresh_contributor(new.user_id);
  end if;
  return null;
end;
$$;
-- "update of <column>" triggers fire only when the UPDATE statement names the
-- column, not when a BEFORE trigger changes it (an author's edit sends an
-- approved post back to pending that way). So compare old and new instead.
create trigger reviews_contributor after insert or delete on public.reviews
  for each row execute function private.ugc_contributor_changed();
create trigger reviews_contributor_update after update on public.reviews
  for each row when ((old.status, old.verification) is distinct from (new.status, new.verification))
  execute function private.ugc_contributor_changed();
create trigger stories_contributor after insert or delete on public.stories
  for each row execute function private.ugc_contributor_changed();
create trigger stories_contributor_update after update on public.stories
  for each row when (old.status is distinct from new.status)
  execute function private.ugc_contributor_changed();

-- Same fix for the rating aggregate (Phase 1): an edited review left the
-- queue's count and averages unchanged until a moderator decided.
drop trigger reviews_after_change on public.reviews;
create trigger reviews_after_change after insert or delete on public.reviews
  for each row execute function private.reviews_after_change();
create trigger reviews_after_update after update on public.reviews
  for each row when (
    (old.status, old.rating, old.rating_value, old.rating_experience, old.rating_safety, old.rating_staff,
     old.rating_cleanliness, old.verification, old.visited_month, old.target_type, old.destination_id, old.poi_id)
    is distinct from
    (new.status, new.rating, new.rating_value, new.rating_experience, new.rating_safety, new.rating_staff,
     new.rating_cleanliness, new.verification, new.visited_month, new.target_type, new.destination_id, new.poi_id)
  )
  execute function private.reviews_after_change();

-- -----------------------------------------------------------------------------
-- 5. Duplicate-text detection
-- -----------------------------------------------------------------------------
-- Plain text of a story for trigram comparison. pg_trgm ignores punctuation,
-- so the JSON array of text values compares like the plain text.
create or replace function private.story_text(p_title text, p_excerpt text, p_body jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select concat_ws(' ', p_title, p_excerpt, jsonb_path_query_array(p_body, 'strict $.**.text')::text);
$$;

-- Other reviews (or stories) whose text is at least p_threshold similar to
-- this one (trigram similarity, 0..1). Moderators and the service role only.
-- Reviews use the body trigram index, which applies pg_trgm's default 0.3
-- threshold first, so thresholds below 0.3 behave as 0.3.
create or replace function public.similar_ugc(p_kind text, p_id uuid, p_threshold real default 0.6,
                                              p_limit integer default 5)
returns table (id uuid, user_id uuid, status public.moderation_status, similarity real, same_author boolean)
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user uuid;
  v_text text;
begin
  if not ((select auth.role()) = 'service_role' or private.has_any_role('{moderator}')) then
    raise exception 'Only moderators can compare content.' using errcode = 'PT403';
  end if;

  if p_kind = 'review' then
    select r.user_id, r.body into v_user, v_text from public.reviews r where r.id = p_id;
    if v_text is null then
      return;
    end if;
    return query
      select r.id, r.user_id, r.status, extensions.similarity(r.body, v_text), r.user_id = v_user
      from public.reviews r
      where r.id <> p_id
        and r.body operator(extensions.%) v_text
        and extensions.similarity(r.body, v_text) >= p_threshold
      order by 4 desc
      limit least(p_limit, 20);
  elsif p_kind = 'story' then
    select s.user_id, private.story_text(s.title, s.excerpt, s.body) into v_user, v_text
    from public.stories s where s.id = p_id;
    if v_text is null then
      return;
    end if;
    return query
      select s.id, s.user_id, s.status,
             extensions.similarity(private.story_text(s.title, s.excerpt, s.body), v_text), s.user_id = v_user
      from public.stories s
      where s.id <> p_id
        and extensions.similarity(private.story_text(s.title, s.excerpt, s.body), v_text) >= p_threshold
      order by 4 desc
      limit least(p_limit, 20);
  else
    raise exception 'Kind must be review or story.' using errcode = 'PT422';
  end if;
end;
$$;
revoke all on function public.similar_ugc(text, uuid, real, integer) from public, anon;
grant execute on function public.similar_ugc(text, uuid, real, integer) to authenticated, service_role;

-- Moderation details for a batch of reviews or stories: the stored pre-screen,
-- the verification note, and abuse signals. ip_accounts counts the distinct
-- accounts that posted from the same network (keyed IP hash) in the last 90
-- days, including this author: 2 or more is worth a look.
create or replace function public.ugc_moderation_info(p_kind text, p_ids uuid[])
returns table (id uuid, ai_screen jsonb, ai_flags text[], ai_risk numeric, verification_note text,
               ip_accounts integer, author_approved integer, author_rejected integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.has_any_role('{moderator}') then
    raise exception 'Only moderators can see moderation details.' using errcode = 'PT403';
  end if;
  if coalesce(array_length(p_ids, 1), 0) > 100 then
    raise exception 'At most 100 items at a time.' using errcode = 'PT422';
  end if;

  return query
    with items as (
      select r.id, r.user_id, r.ai_screen, r.ai_flags, r.ai_risk, r.verification_note, r.ip_hash
      from public.reviews r where p_kind = 'review' and r.id = any (p_ids)
      union all
      select s.id, s.user_id, s.ai_screen, s.ai_flags, s.ai_risk, null::text, s.ip_hash
      from public.stories s where p_kind = 'story' and s.id = any (p_ids)
    ),
    recent as (
      select r.user_id, r.ip_hash from public.reviews r
      where r.ip_hash is not null and r.created_at > now() - interval '90 days'
      union all
      select s.user_id, s.ip_hash from public.stories s
      where s.ip_hash is not null and s.created_at > now() - interval '90 days'
    )
    select i.id, i.ai_screen, i.ai_flags, i.ai_risk, i.verification_note,
           case when i.ip_hash is null then null
                else (select count(distinct x.user_id)::integer from recent x where x.ip_hash = i.ip_hash) end,
           ((select count(*) from public.reviews r where r.user_id = i.user_id and r.status = 'approved')
            + (select count(*) from public.stories s where s.user_id = i.user_id and s.status = 'approved'))::integer,
           ((select count(*) from public.reviews r where r.user_id = i.user_id and r.status in ('rejected', 'removed'))
            + (select count(*) from public.stories s where s.user_id = i.user_id and s.status in ('rejected', 'removed')))::integer
    from items i;
end;
$$;
revoke all on function public.ugc_moderation_info(text, uuid[]) from public, anon;
grant execute on function public.ugc_moderation_info(text, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. The itinerary behind a story
-- -----------------------------------------------------------------------------
-- Trips are owner-only; a published story may link its author's trip, and the
-- link is shown only while the author keeps that trip shared.
create or replace function public.get_story_trip(p_story_id uuid)
returns table (share_id text, title text, days integer)
language sql
stable
security definer
set search_path = ''
as $$
  select t.share_id, t.title,
         case when jsonb_typeof(t.plan -> 'days') = 'array' then jsonb_array_length(t.plan -> 'days') end
  from public.stories s
  join public.trips t on t.id = s.trip_id
  where s.id = p_story_id and s.status = 'approved' and t.is_shared and t.share_id is not null;
$$;
revoke all on function public.get_story_trip(uuid) from public;
grant execute on function public.get_story_trip(uuid) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. New photos need a moderator too
-- -----------------------------------------------------------------------------
-- Text edits already send a post back to `pending` (the before-write
-- triggers). Photos live in media_attachments, so adding one to your own
-- approved or rejected review/story does the same here.
create or replace function private.ugc_photo_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    return null;  -- service role and scripts
  end if;
  if new.review_id is not null then
    update public.reviews
       set status = 'pending', edited_at = now(), moderated_by = null, moderated_at = null, rejection_reason = null
     where id = new.review_id and user_id = v_user and status in ('approved', 'rejected');
  elsif new.story_id is not null then
    update public.stories
       set status = 'pending', edited_at = now(), moderated_by = null, moderated_at = null, rejection_reason = null
     where id = new.story_id and user_id = v_user and status in ('approved', 'rejected');
  end if;
  return null;
end;
$$;
create trigger media_attachments_resubmit after insert on public.media_attachments
  for each row execute function private.ugc_photo_added();
