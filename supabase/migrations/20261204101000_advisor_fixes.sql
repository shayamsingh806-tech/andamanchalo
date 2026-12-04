-- =============================================================================
-- 0011 · Fixes from the Supabase database advisors (first hosted project)
-- =============================================================================
-- 1. "Multiple permissive policies": the `<table>_write` policies were
--    FOR ALL, so Postgres also evaluated them on every SELECT, next to
--    `<table>_select`. Each `_select` policy already lets the same role read
--    everything, so splitting `_write` into INSERT / UPDATE / DELETE keeps
--    behaviour identical and removes the redundant check on reads.
-- 2. "Unindexed foreign keys": deleting a referenced row (an account deletion
--    under DPDP, a lead erasure, a photo delete) makes Postgres find the
--    referencing rows, which is a full scan of every table without an index on
--    the FK column. Most of these columns are empty on most rows (who
--    moderated, who verified, which hero image), so their indexes are partial
--    (`where ... is not null`) and cost almost nothing on writes. The planner
--    still uses them for `col = $1` lookups, FK checks included.
-- tests/db/schema.test.ts asserts both invariants for future migrations.
-- Not changed, by design (see docs/DATABASE-SCHEMA.md §6):
--   * RLS with no policies on embedding_jobs, search_cache, rate_limits,
--     email_log = service role only.
--   * SECURITY DEFINER RPCs callable through the API: each checks the caller's
--     role itself and is covered by tests/db/rls.test.ts.

-- ---------------------------------------------------------------------------
-- 1. Split FOR ALL write policies
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
  r text;
begin
  for t, r in
    select * from (values
      ('content_blocks', '{editor}'), ('faqs', '{editor}'),
      ('tags', '{editor}'), ('destination_tags', '{editor}'), ('poi_tags', '{editor}'),
      ('guide_tags', '{editor}'), ('itinerary_template_tags', '{editor}'),
      ('guide_destinations', '{editor}'), ('redirects', '{editor}'),
      ('site_settings', '{admin}'), ('partners', '{admin}')
    ) as v(tbl, roles)
  loop
    execute format($f$
      drop policy %1$s_write on public.%1$I;
      create policy %1$s_insert on public.%1$I for insert to authenticated
        with check ((select private.has_any_role(%2$L)));
      create policy %1$s_update on public.%1$I for update to authenticated
        using ((select private.has_any_role(%2$L)))
        with check ((select private.has_any_role(%2$L)));
      create policy %1$s_delete on public.%1$I for delete to authenticated
        using ((select private.has_any_role(%2$L)));
    $f$, t, r);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Foreign-key indexes
-- ---------------------------------------------------------------------------
-- References to auth.users (ON DELETE SET NULL): every account deletion.
create index ai_requests_user_id_fk_idx on public.ai_requests (user_id) where user_id is not null;
create index content_blocks_verified_by_fk_idx on public.content_blocks (verified_by) where verified_by is not null;
create index content_reports_handled_by_fk_idx on public.content_reports (handled_by) where handled_by is not null;
create index destinations_created_by_fk_idx on public.destinations (created_by) where created_by is not null;
create index destinations_updated_by_fk_idx on public.destinations (updated_by) where updated_by is not null;
create index guides_created_by_fk_idx on public.guides (created_by) where created_by is not null;
create index guides_updated_by_fk_idx on public.guides (updated_by) where updated_by is not null;
create index itinerary_templates_created_by_fk_idx on public.itinerary_templates (created_by) where created_by is not null;
create index itinerary_templates_updated_by_fk_idx on public.itinerary_templates (updated_by) where updated_by is not null;
create index lead_activities_actor_id_fk_idx on public.lead_activities (actor_id) where actor_id is not null;
create index leads_assigned_to_fk_idx on public.leads (assigned_to) where assigned_to is not null;
create index pois_created_by_fk_idx on public.pois (created_by) where created_by is not null;
create index pois_updated_by_fk_idx on public.pois (updated_by) where updated_by is not null;
create index redirects_created_by_fk_idx on public.redirects (created_by) where created_by is not null;
create index review_responses_responder_id_fk_idx on public.review_responses (responder_id);
create index reviews_moderated_by_fk_idx on public.reviews (moderated_by) where moderated_by is not null;
create index reviews_verified_by_fk_idx on public.reviews (verified_by) where verified_by is not null;
create index site_settings_updated_by_fk_idx on public.site_settings (updated_by) where updated_by is not null;
create index stories_moderated_by_fk_idx on public.stories (moderated_by) where moderated_by is not null;
create index user_roles_granted_by_fk_idx on public.user_roles (granted_by) where granted_by is not null;

-- References to media: every photo/avatar delete.
create index authors_photo_media_id_fk_idx on public.authors (photo_media_id) where photo_media_id is not null;
create index destinations_hero_media_id_fk_idx on public.destinations (hero_media_id) where hero_media_id is not null;
create index destinations_og_media_id_fk_idx on public.destinations (og_media_id) where og_media_id is not null;
create index guides_hero_media_id_fk_idx on public.guides (hero_media_id) where hero_media_id is not null;
create index guides_og_media_id_fk_idx on public.guides (og_media_id) where og_media_id is not null;
create index itinerary_templates_hero_media_id_fk_idx on public.itinerary_templates (hero_media_id) where hero_media_id is not null;
create index itinerary_templates_og_media_id_fk_idx on public.itinerary_templates (og_media_id) where og_media_id is not null;
create index partners_logo_media_id_fk_idx on public.partners (logo_media_id) where logo_media_id is not null;
create index pois_hero_media_id_fk_idx on public.pois (hero_media_id) where hero_media_id is not null;
create index pois_og_media_id_fk_idx on public.pois (og_media_id) where og_media_id is not null;
create index profiles_avatar_media_id_fk_idx on public.profiles (avatar_media_id) where avatar_media_id is not null;
create index stories_cover_media_id_fk_idx on public.stories (cover_media_id) where cover_media_id is not null;

-- References to authors.
create index destinations_author_id_fk_idx on public.destinations (author_id) where author_id is not null;
create index destinations_fact_checked_by_id_fk_idx on public.destinations (fact_checked_by_id) where fact_checked_by_id is not null;
create index guides_author_id_fk_idx on public.guides (author_id) where author_id is not null;
create index guides_fact_checked_by_id_fk_idx on public.guides (fact_checked_by_id) where fact_checked_by_id is not null;
create index itinerary_templates_author_id_fk_idx on public.itinerary_templates (author_id) where author_id is not null;
create index itinerary_templates_fact_checked_by_id_fk_idx on public.itinerary_templates (fact_checked_by_id) where fact_checked_by_id is not null;
create index pois_author_id_fk_idx on public.pois (author_id) where author_id is not null;
create index pois_fact_checked_by_id_fk_idx on public.pois (fact_checked_by_id) where fact_checked_by_id is not null;

-- Content, trips and leads (also read paths: reports per review/story,
-- guides per destination, enquiries and stories per trip).
create index content_reports_review_id_fk_idx on public.content_reports (review_id) where review_id is not null;
create index content_reports_story_id_fk_idx on public.content_reports (story_id) where story_id is not null;
create index guides_primary_destination_id_fk_idx on public.guides (primary_destination_id) where primary_destination_id is not null;
create index itinerary_template_items_transfer_route_id_fk_idx on public.itinerary_template_items (transfer_route_id) where transfer_route_id is not null;
create index leads_trip_id_fk_idx on public.leads (trip_id) where trip_id is not null;
create index rating_aggregates_destination_id_fk_idx on public.rating_aggregates (destination_id) where destination_id is not null;
create index rating_aggregates_poi_id_fk_idx on public.rating_aggregates (poi_id) where poi_id is not null;
create index reviews_verified_booking_id_fk_idx on public.reviews (verified_booking_id) where verified_booking_id is not null;
create index reviews_verified_lead_id_fk_idx on public.reviews (verified_lead_id) where verified_lead_id is not null;
create index stories_trip_id_fk_idx on public.stories (trip_id) where trip_id is not null;
create index trips_source_template_id_fk_idx on public.trips (source_template_id) where source_template_id is not null;
