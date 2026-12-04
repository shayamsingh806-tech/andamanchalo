-- =============================================================================
-- 0001 · Extensions, enums, domains, text search config, private helpers
-- =============================================================================
-- Supabase convention: extensions live in the `extensions` schema. Every
-- reference below is schema-qualified so functions with `search_path = ''`
-- keep working.

create schema if not exists extensions;
create extension if not exists vector   with schema extensions;
create extension if not exists pg_trgm  with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists citext   with schema extensions;

-- Helpers used inside RLS policies and triggers. This schema is NOT exposed
-- through the Data API (PostgREST), but roles need USAGE to evaluate policies.
create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.app_role            as enum ('user', 'moderator', 'editor', 'admin');
create type public.content_status      as enum ('draft', 'in_review', 'published', 'archived');
create type public.moderation_status   as enum ('pending', 'approved', 'rejected', 'removed');
create type public.destination_kind    as enum ('country', 'region', 'place');
create type public.poi_kind            as enum ('attraction', 'activity');
create type public.poi_category        as enum (
  'beach', 'museum', 'historical_site', 'viewpoint', 'island', 'nature', 'wildlife', 'cave',
  'waterfall', 'park', 'market', 'water_sport', 'dive', 'snorkel', 'trek', 'cruise', 'show', 'other'
);
create type public.time_of_day         as enum ('sunrise', 'morning', 'afternoon', 'sunset', 'evening', 'night');
create type public.traveller_type      as enum ('solo', 'couple', 'honeymoon', 'family', 'friends', 'group');
create type public.budget_level        as enum ('budget', 'mid', 'luxury');
create type public.trip_pace           as enum ('relaxed', 'balanced', 'packed');
create type public.block_type          as enum (
  'quick_answer', 'key_facts', 'best_time', 'how_to_reach', 'getting_around', 'where_to_stay',
  'what_to_expect', 'tips', 'key_takeaways', 'rich_text', 'table', 'gallery', 'map'
);
create type public.transfer_mode       as enum ('ferry_govt', 'ferry_private', 'flight', 'road', 'boat');
create type public.review_target       as enum ('destination', 'poi', 'company');
create type public.review_verification as enum ('none', 'lead_match', 'booking_match', 'manual');
create type public.report_reason       as enum ('spam', 'offensive', 'personal_data', 'fake', 'off_topic', 'other');
create type public.report_status       as enum ('open', 'actioned', 'dismissed');
create type public.lead_status         as enum ('new', 'contacted', 'quoted', 'won', 'lost');
create type public.lead_source         as enum ('itinerary_quote', 'contact_form', 'place_enquiry', 'whatsapp_click');
create type public.search_entity       as enum ('destination', 'poi', 'guide', 'itinerary_template', 'story');
create type public.job_status          as enum ('pending', 'processing', 'done', 'failed');
create type public.ai_feature          as enum ('search_parse', 'search_answer', 'itinerary', 'moderation', 'embeddings');
create type public.day_slot            as enum ('morning', 'afternoon', 'evening');

-- URL slug: lowercase, hyphenated, max 100 chars.
create domain public.slug as text
  check (value ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(value) <= 100);

-- ---------------------------------------------------------------------------
-- Full-text search configuration: English stemming + accent folding
-- ("Swarāj" matches "swaraj", "café" matches "cafe").
-- ---------------------------------------------------------------------------
create text search configuration public.app_en (copy = english);
alter text search configuration public.app_en
  alter mapping for hword, hword_part, word with extensions.unaccent, english_stem;

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------

-- Keeps updated_at current on every UPDATE.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Fills published_at the first time a content row becomes 'published'.
create or replace function private.set_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

-- Great-circle distance in km. Used by the related-content engine and the
-- itinerary travel-time estimate (no PostGIS needed at this data size).
create or replace function private.haversine_km(lat1 double precision, lng1 double precision,
                                                lat2 double precision, lng2 double precision)
returns double precision
language sql
immutable
parallel safe
set search_path = ''
as $$
  select 2 * 6371.0088 * asin(sqrt(
           power(sin(radians(lat2 - lat1) / 2), 2) +
           cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
         ));
$$;

-- IMMUTABLE wrapper so text[] can be used inside generated tsvector columns.
create or replace function private.text_array_join(arr text[], sep text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_to_string(arr, sep), '');
$$;
