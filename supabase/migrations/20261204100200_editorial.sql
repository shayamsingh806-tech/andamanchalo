-- =============================================================================
-- 0003 · Media and editorial content
-- =============================================================================
-- Every editorial entity (destinations, pois, guides, itinerary_templates)
-- carries the same SEO / E-E-A-T / workflow columns. Facts that need checking
-- live in content_blocks / faqs with per-block verified_at + sources.

-- ---------------------------------------------------------------------------
-- Media library (editorial images + user uploads)
-- ---------------------------------------------------------------------------
create table public.media (
  id             uuid primary key default gen_random_uuid(),
  bucket         text not null check (bucket in ('media-public', 'ugc-pending', 'ugc-public')),
  path           text not null check (char_length(path) between 1 and 500),
  variants       jsonb not null default '{}'::jsonb,  -- {"avif":{"640":"path",...},"webp":{...}}
  width          integer check (width > 0),
  height         integer check (height > 0),
  blur_data_url  text check (char_length(blur_data_url) <= 4000),
  alt_text       text not null check (char_length(alt_text) between 5 and 250),  -- required (a11y + SEO)
  caption        text check (char_length(caption) <= 500),
  credit         text check (char_length(credit) <= 200),
  credit_url     text,
  license        text,
  is_stock       boolean not null default false,       -- flagged in admin (E-E-A-T prefers originals)
  origin         text not null check (origin in ('editorial', 'review', 'story', 'avatar')),
  visibility     text not null default 'private' check (visibility in ('private', 'public')),
  uploaded_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (bucket, path)
);
create index media_uploaded_by_idx on public.media (uploaded_by);

alter table public.profiles
  add constraint profiles_avatar_media_fk
  foreign key (avatar_media_id) references public.media (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Authors (bylines for E-E-A-T; may be linked to a user account)
-- ---------------------------------------------------------------------------
create table public.authors (
  id              uuid primary key default gen_random_uuid(),
  slug            public.slug not null unique,
  name            text not null check (char_length(name) between 2 and 100),
  profile_id      uuid unique references auth.users (id) on delete set null,
  photo_media_id  uuid references public.media (id) on delete set null,
  job_title       text check (char_length(job_title) <= 120),
  credentials     text[] not null default '{}',
  bio             jsonb,
  location        text check (char_length(location) <= 120),
  same_as         text[] not null default '{}',
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Destinations: country -> region -> place (self-referencing tree)
-- ---------------------------------------------------------------------------
create table public.destinations (
  id                  uuid primary key default gen_random_uuid(),
  kind                public.destination_kind not null,
  parent_id           uuid references public.destinations (id) on delete restrict,
  slug                public.slug not null,
  name                text not null check (char_length(name) between 2 and 120),
  display_name        text check (char_length(display_name) <= 160),   -- e.g. 'Havelock Island (Swaraj Dweep)'
  alt_names           text[] not null default '{}',
  same_as             text[] not null default '{}',
  summary             text check (char_length(summary) <= 500),
  quick_answer        text check (char_length(quick_answer) <= 600),
  body                jsonb,
  hero_media_id       uuid references public.media (id) on delete set null,
  lat                 double precision check (lat between -90 and 90),
  lng                 double precision check (lng between -180 and 180),
  bounds              jsonb,
  default_zoom        smallint check (default_zoom between 1 and 20),
  iso_code            text check (char_length(iso_code) <= 10),
  timezone            text not null default 'Asia/Kolkata',
  sort_order          integer not null default 0,
  travel_speed_kmph   numeric(5, 1) check (travel_speed_kmph > 0),
  -- SEO overrides (null = generated from the fields above)
  seo_title           text check (char_length(seo_title) <= 60),
  seo_description     text check (char_length(seo_description) <= 155),
  canonical_path      text check (canonical_path ~ '^/'),
  og_media_id         uuid references public.media (id) on delete set null,
  noindex             boolean not null default false,
  -- E-E-A-T
  author_id           uuid references public.authors (id) on delete set null,
  fact_checked_by_id  uuid references public.authors (id) on delete set null,
  content_updated_at  timestamptz,
  sources             jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  -- workflow
  status              public.content_status not null default 'draft',
  published_at        timestamptz,
  created_by          uuid references auth.users (id) on delete set null,
  updated_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint destinations_country_has_no_parent check ((kind = 'country') = (parent_id is null)),
  constraint destinations_latlng_pair check ((lat is null) = (lng is null)),
  constraint destinations_published_has_date check (status <> 'published' or published_at is not null)
);
create unique index destinations_parent_slug_key on public.destinations (parent_id, slug) nulls not distinct;
-- /things-to-do/[place] uses the place slug alone, so place slugs are globally unique.
create unique index destinations_place_slug_key on public.destinations (slug) where kind = 'place';
create index destinations_kind_status_idx on public.destinations (kind, status);
create index destinations_parent_idx on public.destinations (parent_id);
create index destinations_latlng_idx on public.destinations (lat, lng);
create index destinations_name_trgm_idx on public.destinations using gin (name extensions.gin_trgm_ops);

-- Enforce country -> region -> place.
create or replace function private.check_destination_hierarchy()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent_kind public.destination_kind;
begin
  if new.parent_id is null then
    return new;  -- country (enforced by check constraint)
  end if;
  select kind into parent_kind from public.destinations where id = new.parent_id;
  if (new.kind = 'region' and parent_kind is distinct from 'country')
     or (new.kind = 'place' and parent_kind is distinct from 'region') then
    raise exception 'destination hierarchy violation: % cannot be a child of %', new.kind, parent_kind
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger destinations_hierarchy before insert or update of kind, parent_id on public.destinations
  for each row execute function private.check_destination_hierarchy();

-- ---------------------------------------------------------------------------
-- Points of interest: attractions AND activities in one table, so reviews,
-- trips, search and galleries have a single foreign-key target.
-- ---------------------------------------------------------------------------
create table public.pois (
  id                    uuid primary key default gen_random_uuid(),
  kind                  public.poi_kind not null,
  category              public.poi_category not null,
  destination_id        uuid not null references public.destinations (id) on delete restrict,  -- a place
  slug                  public.slug not null,
  name                  text not null check (char_length(name) between 2 and 120),
  display_name          text check (char_length(display_name) <= 160),
  alt_names             text[] not null default '{}',
  same_as               text[] not null default '{}',
  summary               text check (char_length(summary) <= 500),
  quick_answer          text check (char_length(quick_answer) <= 600),
  body                  jsonb,
  hero_media_id         uuid references public.media (id) on delete set null,
  area                  text check (char_length(area) <= 80),
  lat                   double precision check (lat between -90 and 90),
  lng                   double precision check (lng between -180 and 180),
  duration_min_minutes  integer check (duration_min_minutes > 0),
  duration_max_minutes  integer check (duration_max_minutes > 0),
  best_time_of_day      public.time_of_day[] not null default '{}',
  best_months           smallint[] not null default '{}' check (best_months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]),
  opening_hours         jsonb,       -- {"mon":[["09:00","17:00"]], ..., "notes": "...", "todo_verify": true}
  closed_weekdays       smallint[] not null default '{}' check (closed_weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  price_min_inr         integer check (price_min_inr >= 0),
  price_max_inr         integer check (price_max_inr >= 0),
  price_note            text check (char_length(price_note) <= 300),
  requires_booking      boolean,
  permit_required       boolean,
  permit_note           text check (char_length(permit_note) <= 300),
  requires_swimming     boolean,
  min_age               smallint check (min_age between 0 and 99),
  kid_friendly          boolean,
  elderly_friendly      boolean,
  mobility_friendly     boolean,
  flight_buffer_hours   smallint check (flight_buffer_hours between 0 and 72),  -- e.g. scuba: no flying within N h
  operator_info         jsonb,
  seo_title             text check (char_length(seo_title) <= 60),
  seo_description       text check (char_length(seo_description) <= 155),
  canonical_path        text check (canonical_path ~ '^/'),
  og_media_id           uuid references public.media (id) on delete set null,
  noindex               boolean not null default false,
  author_id             uuid references public.authors (id) on delete set null,
  fact_checked_by_id    uuid references public.authors (id) on delete set null,
  content_updated_at    timestamptz,
  sources               jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  status                public.content_status not null default 'draft',
  published_at          timestamptz,
  created_by            uuid references auth.users (id) on delete set null,
  updated_by            uuid references auth.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint pois_latlng_pair check ((lat is null) = (lng is null)),
  constraint pois_duration_order check (duration_max_minutes is null or duration_min_minutes is null
                                        or duration_max_minutes >= duration_min_minutes),
  constraint pois_price_order check (price_max_inr is null or price_min_inr is null or price_max_inr >= price_min_inr),
  constraint pois_published_has_date check (status <> 'published' or published_at is not null)
);
-- Attractions are global (/attractions/[slug]); activities are per place (/things-to-do/[place]/[activity]).
create unique index pois_attraction_slug_key on public.pois (slug) where kind = 'attraction';
create unique index pois_activity_slug_key on public.pois (destination_id, slug) where kind = 'activity';
create index pois_destination_idx on public.pois (destination_id, kind, status);
create index pois_latlng_idx on public.pois (lat, lng);
create index pois_best_months_idx on public.pois using gin (best_months);
create index pois_name_trgm_idx on public.pois using gin (name extensions.gin_trgm_ops);

-- A POI must belong to a place, not a country/region.
create or replace function private.check_poi_destination()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.destinations where id = new.destination_id and kind = 'place') then
    raise exception 'pois.destination_id must reference a destination of kind ''place'''
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger pois_destination_is_place before insert or update of destination_id on public.pois
  for each row execute function private.check_poi_destination();

-- ---------------------------------------------------------------------------
-- Guides (long-form)
-- ---------------------------------------------------------------------------
create table public.guides (
  id                      uuid primary key default gen_random_uuid(),
  slug                    public.slug not null unique,
  title                   text not null check (char_length(title) between 5 and 160),
  category                text not null check (category ~ '^[a-z0-9-]{2,40}$'),
  primary_destination_id  uuid references public.destinations (id) on delete set null,
  reading_minutes         smallint check (reading_minutes between 1 and 120),
  summary                 text check (char_length(summary) <= 500),
  quick_answer            text check (char_length(quick_answer) <= 600),
  body                    jsonb,
  hero_media_id           uuid references public.media (id) on delete set null,
  seo_title               text check (char_length(seo_title) <= 60),
  seo_description         text check (char_length(seo_description) <= 155),
  canonical_path          text check (canonical_path ~ '^/'),
  og_media_id             uuid references public.media (id) on delete set null,
  noindex                 boolean not null default false,
  author_id               uuid references public.authors (id) on delete set null,
  fact_checked_by_id      uuid references public.authors (id) on delete set null,
  content_updated_at      timestamptz,
  sources                 jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  status                  public.content_status not null default 'draft',
  published_at            timestamptz,
  created_by              uuid references auth.users (id) on delete set null,
  updated_by              uuid references auth.users (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint guides_published_has_date check (status <> 'published' or published_at is not null)
);
create index guides_status_published_idx on public.guides (status, published_at desc);

create table public.guide_destinations (
  guide_id        uuid not null references public.guides (id) on delete cascade,
  destination_id  uuid not null references public.destinations (id) on delete cascade,
  primary key (guide_id, destination_id)
);
create index guide_destinations_destination_idx on public.guide_destinations (destination_id);

-- ---------------------------------------------------------------------------
-- Inter-island transfers (all facts TODO-VERIFY until checked)
-- ---------------------------------------------------------------------------
create table public.transfer_routes (
  id                    uuid primary key default gen_random_uuid(),
  from_destination_id   uuid not null references public.destinations (id) on delete cascade,
  to_destination_id     uuid not null references public.destinations (id) on delete cascade,
  mode                  public.transfer_mode not null,
  operator_names        text[] not null default '{}',
  duration_min_minutes  integer check (duration_min_minutes > 0),
  duration_max_minutes  integer check (duration_max_minutes > 0),
  price_min_inr         integer check (price_min_inr >= 0),
  price_max_inr         integer check (price_max_inr >= 0),
  departures            jsonb,
  booking_url           text,
  buffer_minutes        integer not null default 60 check (buffer_minutes between 0 and 600),
  notes                 text check (char_length(notes) <= 1000),
  verified_at           timestamptz,
  needs_verification    boolean not null default true,
  sources               jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  status                public.content_status not null default 'draft',
  published_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint transfer_routes_distinct_ends check (from_destination_id <> to_destination_id),
  constraint transfer_routes_published_has_date check (status <> 'published' or published_at is not null)
);
create index transfer_routes_from_idx on public.transfer_routes (from_destination_id);
create index transfer_routes_to_idx on public.transfer_routes (to_destination_id);

-- ---------------------------------------------------------------------------
-- Sample itineraries (editorial)
-- ---------------------------------------------------------------------------
create table public.itinerary_templates (
  id                  uuid primary key default gen_random_uuid(),
  slug                public.slug not null unique,
  title               text not null check (char_length(title) between 5 and 160),
  region_id           uuid not null references public.destinations (id) on delete restrict,
  days                smallint not null check (days between 1 and 21),
  traveller_types     public.traveller_type[] not null default '{}',
  budget_level        public.budget_level,
  est_cost_min_inr    integer check (est_cost_min_inr >= 0),
  est_cost_max_inr    integer check (est_cost_max_inr >= 0),
  summary             text check (char_length(summary) <= 500),
  quick_answer        text check (char_length(quick_answer) <= 600),
  body                jsonb,
  hero_media_id       uuid references public.media (id) on delete set null,
  seo_title           text check (char_length(seo_title) <= 60),
  seo_description     text check (char_length(seo_description) <= 155),
  canonical_path      text check (canonical_path ~ '^/'),
  og_media_id         uuid references public.media (id) on delete set null,
  noindex             boolean not null default false,
  author_id           uuid references public.authors (id) on delete set null,
  fact_checked_by_id  uuid references public.authors (id) on delete set null,
  content_updated_at  timestamptz,
  sources             jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  status              public.content_status not null default 'draft',
  published_at        timestamptz,
  created_by          uuid references auth.users (id) on delete set null,
  updated_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint itinerary_templates_published_has_date check (status <> 'published' or published_at is not null)
);
create index itinerary_templates_status_idx on public.itinerary_templates (status, published_at desc);
create index itinerary_templates_region_idx on public.itinerary_templates (region_id);

create table public.itinerary_template_items (
  id                 uuid primary key default gen_random_uuid(),
  template_id        uuid not null references public.itinerary_templates (id) on delete cascade,
  day                smallint not null check (day between 1 and 21),
  slot               public.day_slot not null,
  position           smallint not null default 0,
  poi_id             uuid references public.pois (id) on delete restrict,
  transfer_route_id  uuid references public.transfer_routes (id) on delete restrict,
  custom_title       text check (char_length(custom_title) <= 120),
  notes              text check (char_length(notes) <= 1000),
  start_time         time,
  duration_minutes   integer check (duration_minutes > 0),
  constraint itinerary_template_items_has_content check (num_nonnulls(poi_id, transfer_route_id, custom_title) >= 1),
  unique (template_id, day, slot, position)
);
create index itinerary_template_items_poi_idx on public.itinerary_template_items (poi_id);

-- ---------------------------------------------------------------------------
-- Fact blocks (AEO/GEO): each block has its own verified_at + sources.
-- Exactly one owner per row.
-- ---------------------------------------------------------------------------
create table public.content_blocks (
  id                     uuid primary key default gen_random_uuid(),
  destination_id         uuid references public.destinations (id) on delete cascade,
  poi_id                 uuid references public.pois (id) on delete cascade,
  guide_id               uuid references public.guides (id) on delete cascade,
  itinerary_template_id  uuid references public.itinerary_templates (id) on delete cascade,
  block_type             public.block_type not null,
  position               smallint not null default 0,
  heading                text check (char_length(heading) <= 200),
  data                   jsonb not null,
  verified_at            timestamptz,
  verified_by            uuid references auth.users (id) on delete set null,
  needs_verification     boolean not null default true,
  sources                jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint content_blocks_one_owner check (num_nonnulls(destination_id, poi_id, guide_id, itinerary_template_id) = 1)
);
create index content_blocks_destination_idx on public.content_blocks (destination_id, position) where destination_id is not null;
create index content_blocks_poi_idx on public.content_blocks (poi_id, position) where poi_id is not null;
create index content_blocks_guide_idx on public.content_blocks (guide_id, position) where guide_id is not null;
create index content_blocks_template_idx on public.content_blocks (itinerary_template_id, position) where itinerary_template_id is not null;
create index content_blocks_verification_idx on public.content_blocks (verified_at) where needs_verification or verified_at is not null;

create table public.faqs (
  id                     uuid primary key default gen_random_uuid(),
  destination_id         uuid references public.destinations (id) on delete cascade,
  poi_id                 uuid references public.pois (id) on delete cascade,
  guide_id               uuid references public.guides (id) on delete cascade,
  itinerary_template_id  uuid references public.itinerary_templates (id) on delete cascade,
  question               text not null check (char_length(question) between 5 and 250),
  answer                 text not null check (char_length(answer) between 10 and 1500),
  position               smallint not null default 0,
  verified_at            timestamptz,
  needs_verification     boolean not null default true,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint faqs_one_owner check (num_nonnulls(destination_id, poi_id, guide_id, itinerary_template_id) = 1)
);
create index faqs_destination_idx on public.faqs (destination_id, position) where destination_id is not null;
create index faqs_poi_idx on public.faqs (poi_id, position) where poi_id is not null;
create index faqs_guide_idx on public.faqs (guide_id, position) where guide_id is not null;
create index faqs_template_idx on public.faqs (itinerary_template_id, position) where itinerary_template_id is not null;

-- ---------------------------------------------------------------------------
-- Tags
-- ---------------------------------------------------------------------------
create table public.tags (
  id    uuid primary key default gen_random_uuid(),
  slug  public.slug not null unique,
  name  text not null check (char_length(name) between 2 and 60),
  kind  text not null check (kind in ('interest', 'feature', 'audience'))
);
create table public.destination_tags (
  destination_id uuid not null references public.destinations (id) on delete cascade,
  tag_id         uuid not null references public.tags (id) on delete cascade,
  primary key (destination_id, tag_id)
);
create table public.poi_tags (
  poi_id uuid not null references public.pois (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  primary key (poi_id, tag_id)
);
create table public.guide_tags (
  guide_id uuid not null references public.guides (id) on delete cascade,
  tag_id   uuid not null references public.tags (id) on delete cascade,
  primary key (guide_id, tag_id)
);
create table public.itinerary_template_tags (
  itinerary_template_id uuid not null references public.itinerary_templates (id) on delete cascade,
  tag_id                uuid not null references public.tags (id) on delete cascade,
  primary key (itinerary_template_id, tag_id)
);
create index destination_tags_tag_idx on public.destination_tags (tag_id);
create index poi_tags_tag_idx on public.poi_tags (tag_id);
create index guide_tags_tag_idx on public.guide_tags (tag_id);
create index itinerary_template_tags_tag_idx on public.itinerary_template_tags (tag_id);

-- ---------------------------------------------------------------------------
-- Is the owning editorial entity publicly visible? (used by child-table RLS)
-- ---------------------------------------------------------------------------
create or replace function private.is_entity_public(p_destination_id uuid, p_poi_id uuid,
                                                    p_guide_id uuid, p_template_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_destination_id is not null then exists (
      select 1 from public.destinations
      where id = p_destination_id and status = 'published' and published_at <= now())
    when p_poi_id is not null then exists (
      select 1 from public.pois
      where id = p_poi_id and status = 'published' and published_at <= now())
    when p_guide_id is not null then exists (
      select 1 from public.guides
      where id = p_guide_id and status = 'published' and published_at <= now())
    when p_template_id is not null then exists (
      select 1 from public.itinerary_templates
      where id = p_template_id and status = 'published' and published_at <= now())
    else false
  end;
$$;
revoke all on function private.is_entity_public(uuid, uuid, uuid, uuid) from public;
grant execute on function private.is_entity_public(uuid, uuid, uuid, uuid) to anon, authenticated, service_role;

-- updated_at / published_at triggers
create trigger authors_updated_at before update on public.authors
  for each row execute function private.set_updated_at();
create trigger destinations_updated_at before update on public.destinations
  for each row execute function private.set_updated_at();
create trigger pois_updated_at before update on public.pois
  for each row execute function private.set_updated_at();
create trigger guides_updated_at before update on public.guides
  for each row execute function private.set_updated_at();
create trigger transfer_routes_updated_at before update on public.transfer_routes
  for each row execute function private.set_updated_at();
create trigger itinerary_templates_updated_at before update on public.itinerary_templates
  for each row execute function private.set_updated_at();
create trigger content_blocks_updated_at before update on public.content_blocks
  for each row execute function private.set_updated_at();
create trigger faqs_updated_at before update on public.faqs
  for each row execute function private.set_updated_at();

create trigger destinations_published_at before insert or update of status on public.destinations
  for each row execute function private.set_published_at();
create trigger pois_published_at before insert or update of status on public.pois
  for each row execute function private.set_published_at();
create trigger guides_published_at before insert or update of status on public.guides
  for each row execute function private.set_published_at();
create trigger transfer_routes_published_at before insert or update of status on public.transfer_routes
  for each row execute function private.set_published_at();
create trigger itinerary_templates_published_at before insert or update of status on public.itinerary_templates
  for each row execute function private.set_published_at();
