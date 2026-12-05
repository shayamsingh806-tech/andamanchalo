-- =============================================================================
-- Base seed: runtime settings and taxonomy only. Idempotent and
-- non-destructive (never overwrites values an admin has changed).
-- Destination/POI content lives in content/seed (typed, TODO-VERIFY marked)
-- and is loaded by `npm run db:seed`.
-- Applied by `supabase db reset`, `supabase db push --include-seed` and the
-- test harness.
-- =============================================================================

insert into public.site_settings (key, value, is_public) values
  -- Which AI crawlers robots.txt allows (admin can toggle each one).
  ('ai_crawlers',
   '{"GPTBot": true, "OAI-SearchBot": true, "ClaudeBot": true, "PerplexityBot": true, "Google-Extended": true}',
   true),
  -- UGC auto-approval stays off until moderation volume justifies it.
  ('auto_approve', '{"enabled": false, "min_trust_level": 3}', false),
  -- AI search quotas per hour.
  ('search_limits', '{"guest_per_hour": 20, "user_per_hour": 60}', false),
  -- AI-generated itineraries per hour (0 turns AI plans off for that group;
  -- the quick planner still works).
  ('itinerary_limits', '{"guest_per_hour": 5, "user_per_hour": 20}', false),
  -- Itinerary engine tuning: straight-line km x road_factor approximates road
  -- distance when no route data exists. A planning heuristic, not a fact
  -- shown to users.
  ('itinerary', '{"road_factor": 1.3}', false),
  -- Edited in /admin/settings; empty values fall back to NEXT_PUBLIC_* env.
  ('whatsapp', '{"number": null}', true),
  ('analytics', '{"ga4_id": null, "clarity_id": null}', true)
on conflict (key) do nothing;

-- Interest tags used by search filters and the itinerary builder.
insert into public.tags (slug, name, kind) values
  ('beaches', 'Beaches', 'interest'),
  ('scuba-snorkelling', 'Scuba & snorkelling', 'interest'),
  ('adventure', 'Adventure', 'interest'),
  ('history', 'History', 'interest'),
  ('nature', 'Nature', 'interest'),
  ('food', 'Food', 'interest'),
  ('photography', 'Photography', 'interest'),
  ('relaxation', 'Relaxation', 'interest')
on conflict (slug) do nothing;
