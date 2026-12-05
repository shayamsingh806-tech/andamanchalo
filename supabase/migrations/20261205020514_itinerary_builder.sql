-- =============================================================================
-- Itinerary builder (Phase 4)
-- =============================================================================

-- Quote requests carry a frozen copy of the trip (inputs + plan). Cap its size
-- like trips.plan, so a crafted request can't store an oversized payload.
alter table public.leads
  add constraint leads_trip_snapshot_size
  check (trip_snapshot is null or (jsonb_typeof(trip_snapshot) = 'object' and pg_column_size(trip_snapshot) <= 262144));

-- Hourly limits on AI-generated itineraries (lib/itinerary/quota.ts). Also in
-- seed.sql; inserted here so existing databases get the default. Never
-- overwrites a value an admin has changed.
insert into public.site_settings (key, value, is_public) values
  ('itinerary_limits', '{"guest_per_hour": 5, "user_per_hour": 20}', false)
on conflict (key) do nothing;
