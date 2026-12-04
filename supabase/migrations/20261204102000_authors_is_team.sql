-- =============================================================================
-- 0012 · Team bylines
-- =============================================================================
-- An author can be a team (e.g. "Andaman Chalo Editorial Team") rather than a
-- named person. Structured data then describes the byline as an Organization
-- instead of a Person, so we never present a team as an individual.
alter table public.authors
  add column is_team boolean not null default false;
