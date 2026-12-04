-- =============================================================================
-- 0008 · Row Level Security and privileges
-- =============================================================================
-- Model (see docs/DATABASE-SCHEMA.md §6):
--   * RLS is enabled on EVERY table in `public` (asserted by tests/db).
--   * anon never writes directly; public forms (leads, guest reports) go through
--     server actions that validate, check Turnstile + rate limits, then use the
--     service role (which bypasses RLS) from server-only code.
--   * Privileged columns (status, verification, counters, roles...) are protected
--     with column-level GRANTs and only change through SECURITY DEFINER RPCs.
--   * Policy helpers are wrapped in (select ...) so they run once per statement.
--   * Editor/moderator checks go through private.has_any_role(); admin passes all.

-- ---------------------------------------------------------------------------
-- 1. Enable RLS everywhere
-- ---------------------------------------------------------------------------
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Baseline privileges (Supabase grants ALL to the API roles by default)
-- ---------------------------------------------------------------------------
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- Service-only tables: no API access at all.
revoke all on public.embedding_jobs, public.search_cache, public.rate_limits, public.email_log
  from anon, authenticated;

-- Read-only (for the roles that can see them) from the API.
revoke insert, update, delete on
  public.user_roles, public.user_badges, public.rating_aggregates,
  public.search_documents, public.search_chunks, public.search_logs, public.ai_requests,
  public.audit_log, public.bookings
  from authenticated;
revoke insert, update on public.review_responses from authenticated;  -- via respond_to_review()

-- Column-level privileges for user-writable tables.
revoke insert, update, delete on public.profiles from authenticated;
grant update (username, display_name, avatar_media_id, bio, home_city, country_code)
  on public.profiles to authenticated;

revoke insert, update, delete on public.profile_private from authenticated;
grant update (phone, marketing_opt_in, consent_version, consent_at)
  on public.profile_private to authenticated;

revoke insert, update on public.reviews from authenticated;
grant insert (target_type, destination_id, poi_id, rating, rating_value, rating_experience,
              rating_safety, rating_staff, rating_cleanliness, title, body, tips,
              visited_month, traveller_type, ip_hash, ua_hash)
  on public.reviews to authenticated;
grant update (rating, rating_value, rating_experience, rating_safety, rating_staff,
              rating_cleanliness, title, body, tips, visited_month, traveller_type)
  on public.reviews to authenticated;

revoke insert, update on public.review_votes from authenticated;
grant insert (review_id) on public.review_votes to authenticated;

revoke insert, update on public.stories from authenticated;
grant insert (title, excerpt, cover_media_id, body, trip_start, trip_end, trip_id, ip_hash, ua_hash)
  on public.stories to authenticated;
grant update (title, excerpt, cover_media_id, body, trip_start, trip_end, trip_id)
  on public.stories to authenticated;

revoke insert, update, delete on public.content_reports from authenticated;
grant insert (review_id, story_id, reason, details) on public.content_reports to authenticated;
grant update (status, handled_by, handled_at, resolution_note) on public.content_reports to authenticated;

revoke insert, update on public.trips from authenticated;
grant insert (title, inputs, plan, plan_version, generated_by, source_template_id, is_shared)
  on public.trips to authenticated;
grant update (title, inputs, plan, plan_version, generated_by, source_template_id, is_shared)
  on public.trips to authenticated;

revoke insert, update on public.media from authenticated;
grant insert (bucket, path, variants, width, height, blur_data_url, alt_text, caption, credit,
              credit_url, license, is_stock, origin, visibility)
  on public.media to authenticated;
grant update (variants, width, height, blur_data_url, alt_text, caption, credit, credit_url,
              license, is_stock, visibility)
  on public.media to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Policies
-- ---------------------------------------------------------------------------

-- Editorial entities: public when published; editors see and write everything;
-- only admins hard-delete (editors archive instead).
do $$
declare
  t text;
begin
  foreach t in array array['destinations', 'pois', 'guides', 'itinerary_templates', 'transfer_routes'] loop
    execute format($f$
      create policy %1$s_select on public.%1$I for select to anon, authenticated
        using ((status = 'published' and published_at <= now())
               or (select private.has_any_role('{editor}')));
      create policy %1$s_insert on public.%1$I for insert to authenticated
        with check ((select private.has_any_role('{editor}')));
      create policy %1$s_update on public.%1$I for update to authenticated
        using ((select private.has_any_role('{editor}')))
        with check ((select private.has_any_role('{editor}')));
      create policy %1$s_delete on public.%1$I for delete to authenticated
        using ((select private.has_any_role('{admin}')));
    $f$, t);
  end loop;
end;
$$;

create policy itinerary_template_items_select on public.itinerary_template_items for select to anon, authenticated
  using (exists (select 1 from public.itinerary_templates t
                 where t.id = template_id and t.status = 'published' and t.published_at <= now())
         or (select private.has_any_role('{editor}')));
create policy itinerary_template_items_insert on public.itinerary_template_items for insert to authenticated
  with check ((select private.has_any_role('{editor}')));
create policy itinerary_template_items_update on public.itinerary_template_items for update to authenticated
  using ((select private.has_any_role('{editor}'))) with check ((select private.has_any_role('{editor}')));
create policy itinerary_template_items_delete on public.itinerary_template_items for delete to authenticated
  using ((select private.has_any_role('{editor}')));

-- Fact blocks and FAQs follow their owner's visibility.
do $$
declare
  t text;
begin
  foreach t in array array['content_blocks', 'faqs'] loop
    execute format($f$
      create policy %1$s_select on public.%1$I for select to anon, authenticated
        using (private.is_entity_public(destination_id, poi_id, guide_id, itinerary_template_id)
               or (select private.has_any_role('{editor}')));
      create policy %1$s_write on public.%1$I for all to authenticated
        using ((select private.has_any_role('{editor}')))
        with check ((select private.has_any_role('{editor}')));
    $f$, t);
  end loop;
end;
$$;

-- Taxonomy and join tables: readable by all, written by editors.
do $$
declare
  t text;
begin
  foreach t in array array['tags', 'destination_tags', 'poi_tags', 'guide_tags',
                           'itinerary_template_tags', 'guide_destinations'] loop
    execute format($f$
      create policy %1$s_select on public.%1$I for select to anon, authenticated using (true);
      create policy %1$s_write on public.%1$I for all to authenticated
        using ((select private.has_any_role('{editor}')))
        with check ((select private.has_any_role('{editor}')));
    $f$, t);
  end loop;
end;
$$;

create policy authors_select on public.authors for select to anon, authenticated
  using (is_active or (select private.has_any_role('{editor}')));
create policy authors_insert on public.authors for insert to authenticated
  with check ((select private.has_any_role('{editor}')));
create policy authors_update on public.authors for update to authenticated
  using ((select private.has_any_role('{editor}'))) with check ((select private.has_any_role('{editor}')));
create policy authors_delete on public.authors for delete to authenticated
  using ((select private.has_any_role('{admin}')));

-- Media library
create policy media_select on public.media for select to anon, authenticated
  using (visibility = 'public'
         or uploaded_by = (select auth.uid())
         or (select private.has_any_role('{moderator,editor}')));
create policy media_insert on public.media for insert to authenticated
  with check (
    (select private.has_any_role('{editor}'))
    or (uploaded_by = (select auth.uid())
        and origin in ('review', 'story', 'avatar')
        and bucket = 'ugc-pending'
        and visibility = 'private'
        and variants = '{}'::jsonb
        and path like (select auth.uid())::text || '/%'));
create policy media_update on public.media for update to authenticated
  using ((select private.has_any_role('{editor}'))) with check ((select private.has_any_role('{editor}')));
create policy media_delete on public.media for delete to authenticated
  using ((select private.has_any_role('{editor}'))
         or (uploaded_by = (select auth.uid()) and visibility = 'private'));

-- Identity
create policy profiles_select on public.profiles for select to anon, authenticated using (true);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid())
              and (avatar_media_id is null
                   or exists (select 1 from public.media m
                              where m.id = avatar_media_id and m.uploaded_by = (select auth.uid()))));

create policy profile_private_select on public.profile_private for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_any_role('{admin}')));
create policy profile_private_update_own on public.profile_private for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_any_role('{admin}')));

create policy user_badges_select on public.user_badges for select to anon, authenticated using (true);

-- Reviews
create policy reviews_select on public.reviews for select to anon, authenticated
  using (status = 'approved'
         or user_id = (select auth.uid())
         or (select private.has_any_role('{moderator}')));
create policy reviews_insert on public.reviews for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and verification = 'none');
create policy reviews_update_own on public.reviews for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy reviews_delete on public.reviews for delete to authenticated
  using (user_id = (select auth.uid()) or (select private.has_any_role('{admin}')));

create policy review_responses_select on public.review_responses for select to anon, authenticated
  using (exists (select 1 from public.reviews r where r.id = review_id and r.status = 'approved')
         or (select private.has_any_role('{editor,moderator}')));
create policy review_responses_delete on public.review_responses for delete to authenticated
  using ((select private.has_any_role('{admin}')));

create policy review_votes_select_own on public.review_votes for select to authenticated
  using (user_id = (select auth.uid()));
create policy review_votes_insert_own on public.review_votes for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.reviews r
                          where r.id = review_id and r.status = 'approved'
                            and r.user_id <> (select auth.uid())));
create policy review_votes_delete_own on public.review_votes for delete to authenticated
  using (user_id = (select auth.uid()));

-- Stories
create policy stories_select on public.stories for select to anon, authenticated
  using (status = 'approved'
         or user_id = (select auth.uid())
         or (select private.has_any_role('{moderator}')));
create policy stories_insert on public.stories for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending'
              and (trip_id is null
                   or exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid())))
              and (cover_media_id is null
                   or exists (select 1 from public.media m
                              where m.id = cover_media_id and m.uploaded_by = (select auth.uid()))));
create policy stories_update_own on public.stories for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and (trip_id is null
                   or exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid())))
              and (cover_media_id is null
                   or exists (select 1 from public.media m
                              where m.id = cover_media_id and m.uploaded_by = (select auth.uid()))));
create policy stories_delete on public.stories for delete to authenticated
  using (user_id = (select auth.uid()) or (select private.has_any_role('{admin}')));

do $$
declare
  t text;
begin
  foreach t in array array['story_destinations', 'story_pois'] loop
    execute format($f$
      create policy %1$s_select on public.%1$I for select to anon, authenticated
        using (exists (select 1 from public.stories s where s.id = story_id));  -- story RLS applies
      create policy %1$s_insert on public.%1$I for insert to authenticated
        with check (exists (select 1 from public.stories s
                            where s.id = story_id and s.user_id = (select auth.uid()))
                    or (select private.has_any_role('{editor}')));
      create policy %1$s_delete on public.%1$I for delete to authenticated
        using (exists (select 1 from public.stories s
                       where s.id = story_id and s.user_id = (select auth.uid()))
               or (select private.has_any_role('{editor}')));
    $f$, t);
  end loop;
end;
$$;
revoke update on public.story_destinations, public.story_pois from authenticated;

-- Reports: signed-in users file reports on content they can see; moderators handle them.
create policy content_reports_select on public.content_reports for select to authenticated
  using ((select private.has_any_role('{moderator}')));
create policy content_reports_insert on public.content_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and status = 'open'
              and (review_id is null or exists (select 1 from public.reviews r where r.id = review_id))
              and (story_id is null or exists (select 1 from public.stories s where s.id = story_id)));
create policy content_reports_update on public.content_reports for update to authenticated
  using ((select private.has_any_role('{moderator}'))) with check ((select private.has_any_role('{moderator}')));

create policy rating_aggregates_select on public.rating_aggregates for select to anon, authenticated using (true);

-- Photos attached to content follow their parent's visibility.
create policy media_attachments_select on public.media_attachments for select to anon, authenticated
  using (
    (review_id is null and story_id is null
       and private.is_entity_public(destination_id, poi_id, guide_id, itinerary_template_id))
    or (review_id is not null and exists (select 1 from public.reviews r where r.id = review_id))  -- review RLS
    or (story_id is not null and exists (select 1 from public.stories s where s.id = story_id))    -- story RLS
    or (select private.has_any_role('{editor,moderator}')));
create policy media_attachments_insert on public.media_attachments for insert to authenticated
  with check (
    (select private.has_any_role('{editor}'))
    or (exists (select 1 from public.media m where m.id = media_id and m.uploaded_by = (select auth.uid()))
        and ((review_id is not null and exists (select 1 from public.reviews r
                                                where r.id = review_id and r.user_id = (select auth.uid())))
          or (story_id is not null and exists (select 1 from public.stories s
                                               where s.id = story_id and s.user_id = (select auth.uid()))))));
create policy media_attachments_update on public.media_attachments for update to authenticated
  using ((select private.has_any_role('{editor}'))) with check ((select private.has_any_role('{editor}')));
create policy media_attachments_delete on public.media_attachments for delete to authenticated
  using ((select private.has_any_role('{editor}'))
         or exists (select 1 from public.reviews r where r.id = review_id and r.user_id = (select auth.uid()))
         or exists (select 1 from public.stories s where s.id = story_id and s.user_id = (select auth.uid())));

-- Trips: owner only. Shared trips are read through get_shared_trip().
create policy trips_select_own on public.trips for select to authenticated
  using (owner_id = (select auth.uid()));
create policy trips_insert_own on public.trips for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy trips_update_own on public.trips for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy trips_delete_own on public.trips for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Leads (PII): admins only.
create policy leads_admin on public.leads for all to authenticated
  using ((select private.has_any_role('{admin}'))) with check ((select private.has_any_role('{admin}')));
create policy lead_activities_admin on public.lead_activities for all to authenticated
  using ((select private.has_any_role('{admin}'))) with check ((select private.has_any_role('{admin}')));

create policy bookings_select on public.bookings for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_any_role('{admin}')));

-- Search: only published content is indexed, so the index is public.
create policy search_documents_select on public.search_documents for select to anon, authenticated using (true);
create policy search_chunks_select on public.search_chunks for select to anon, authenticated using (true);
create policy search_logs_select on public.search_logs for select to authenticated
  using ((select private.has_any_role('{editor}')));
create policy ai_requests_select on public.ai_requests for select to authenticated
  using ((select private.has_any_role('{editor}')));
-- embedding_jobs, search_cache, rate_limits, email_log: RLS on, no policies = service role only.

-- Site operations
create policy site_settings_select on public.site_settings for select to anon, authenticated
  using (is_public or (select private.has_any_role('{admin}')));
create policy site_settings_write on public.site_settings for all to authenticated
  using ((select private.has_any_role('{admin}'))) with check ((select private.has_any_role('{admin}')));

create policy redirects_select on public.redirects for select to anon, authenticated using (true);
create policy redirects_write on public.redirects for all to authenticated
  using ((select private.has_any_role('{editor}'))) with check ((select private.has_any_role('{editor}')));

create policy partners_select on public.partners for select to anon, authenticated
  using (is_active or (select private.has_any_role('{admin}')));
create policy partners_write on public.partners for all to authenticated
  using ((select private.has_any_role('{admin}'))) with check ((select private.has_any_role('{admin}')));

create policy audit_log_select on public.audit_log for select to authenticated
  using ((select private.has_any_role('{admin}')));
