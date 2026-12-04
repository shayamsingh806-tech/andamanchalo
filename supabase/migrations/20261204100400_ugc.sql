-- =============================================================================
-- 0005 · User-generated content: reviews, stories, reports, photos
-- =============================================================================
-- Privileged columns (status, verification, counters, ai_*) are protected by
-- column-level GRANTs in 0008 and can only change through SECURITY DEFINER RPCs.

-- Turn arbitrary text into a URL slug ('Havelock: Day 1!' -> 'havelock-day-1').
create or replace function private.slugify(input text, max_len integer default 80)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(
    trim(both '-' from left(
      regexp_replace(lower(extensions.unaccent(coalesce(input, ''))), '[^a-z0-9]+', '-', 'g'),
      max_len)),
    ''), 'item');
$$;

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
create table public.reviews (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  target_type          public.review_target not null,
  destination_id       uuid references public.destinations (id) on delete cascade,
  poi_id               uuid references public.pois (id) on delete cascade,
  rating               smallint not null check (rating between 1 and 5),
  rating_value         smallint check (rating_value between 1 and 5),
  rating_experience    smallint check (rating_experience between 1 and 5),
  rating_safety        smallint check (rating_safety between 1 and 5),
  rating_staff         smallint check (rating_staff between 1 and 5),
  rating_cleanliness   smallint check (rating_cleanliness between 1 and 5),
  title                text not null check (char_length(title) between 3 and 120),
  body                 text not null check (char_length(body) between 50 and 5000),
  tips                 text check (char_length(tips) <= 1000),
  visited_month        date not null check (extract(day from visited_month) = 1),
  traveller_type       public.traveller_type not null,
  -- moderation (never user-writable)
  status               public.moderation_status not null default 'pending',
  ai_screen            jsonb,
  ai_flags             text[] not null default '{}',
  ai_risk              numeric(4, 3) check (ai_risk between 0 and 1),
  rejection_reason     text check (char_length(rejection_reason) <= 1000),
  moderated_by         uuid references auth.users (id) on delete set null,
  moderated_at         timestamptz,
  verification         public.review_verification not null default 'none',
  verified_lead_id     uuid references public.leads (id) on delete set null,
  verified_booking_id  uuid references public.bookings (id) on delete set null,
  verification_note    text check (char_length(verification_note) <= 500),
  verified_by          uuid references auth.users (id) on delete set null,
  helpful_count        integer not null default 0 check (helpful_count >= 0),
  report_count         integer not null default 0 check (report_count >= 0),
  -- anti-abuse (pseudonymous; purged after 90 days)
  ip_hash              text,
  ua_hash              text,
  published_at         timestamptz,
  edited_at            timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint reviews_target_matches check (
       (target_type = 'destination' and destination_id is not null and poi_id is null)
    or (target_type = 'poi'         and poi_id is not null and destination_id is null)
    or (target_type = 'company'     and destination_id is null and poi_id is null))
);
-- one review per user per item
create unique index reviews_one_per_poi on public.reviews (user_id, poi_id) where target_type = 'poi';
create unique index reviews_one_per_destination on public.reviews (user_id, destination_id) where target_type = 'destination';
create unique index reviews_one_company on public.reviews (user_id) where target_type = 'company';
create index reviews_poi_listing_idx on public.reviews (poi_id, status, created_at desc) where poi_id is not null;
create index reviews_destination_listing_idx on public.reviews (destination_id, status, created_at desc) where destination_id is not null;
create index reviews_queue_idx on public.reviews (status, created_at);
create index reviews_user_idx on public.reviews (user_id);
create index reviews_ip_hash_idx on public.reviews (ip_hash) where ip_hash is not null;
create index reviews_body_trgm_idx on public.reviews using gin (body extensions.gin_trgm_ops);

create table public.review_responses (
  review_id     uuid primary key references public.reviews (id) on delete cascade,
  responder_id  uuid not null references auth.users (id) on delete restrict,
  body          text not null check (char_length(body) between 2 and 3000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.review_votes (
  review_id   uuid not null references public.reviews (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (review_id, user_id)
);
create index review_votes_user_idx on public.review_votes (user_id);

-- ---------------------------------------------------------------------------
-- Traveller stories
-- ---------------------------------------------------------------------------
create table public.stories (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  slug              public.slug not null unique,     -- set by trigger from the title
  title             text not null check (char_length(title) between 5 and 120),
  excerpt           text check (char_length(excerpt) <= 300),
  cover_media_id    uuid references public.media (id) on delete set null,
  body              jsonb not null check (jsonb_typeof(body) = 'object' and pg_column_size(body) <= 262144),
  trip_start        date,
  trip_end          date,
  trip_id           uuid references public.trips (id) on delete set null,
  status            public.moderation_status not null default 'pending',
  ai_screen         jsonb,
  ai_flags          text[] not null default '{}',
  ai_risk           numeric(4, 3) check (ai_risk between 0 and 1),
  rejection_reason  text check (char_length(rejection_reason) <= 1000),
  moderated_by      uuid references auth.users (id) on delete set null,
  moderated_at      timestamptz,
  report_count      integer not null default 0 check (report_count >= 0),
  seo_title         text check (char_length(seo_title) <= 60),
  seo_description   text check (char_length(seo_description) <= 155),
  ip_hash           text,
  ua_hash           text,
  published_at      timestamptz,
  edited_at         timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint stories_trip_dates check (trip_end is null or trip_start is null or trip_end >= trip_start)
);
create index stories_status_idx on public.stories (status, published_at desc);
create index stories_user_idx on public.stories (user_id);

create table public.story_destinations (
  story_id        uuid not null references public.stories (id) on delete cascade,
  destination_id  uuid not null references public.destinations (id) on delete cascade,
  primary key (story_id, destination_id)
);
create index story_destinations_destination_idx on public.story_destinations (destination_id);

create table public.story_pois (
  story_id  uuid not null references public.stories (id) on delete cascade,
  poi_id    uuid not null references public.pois (id) on delete cascade,
  primary key (story_id, poi_id)
);
create index story_pois_poi_idx on public.story_pois (poi_id);

-- ---------------------------------------------------------------------------
-- Reports on UGC (signed-in users directly; guests through a Turnstile-
-- protected server action using the service role)
-- ---------------------------------------------------------------------------
create table public.content_reports (
  id               uuid primary key default gen_random_uuid(),
  reporter_id      uuid default auth.uid() references auth.users (id) on delete set null,
  review_id        uuid references public.reviews (id) on delete cascade,
  story_id         uuid references public.stories (id) on delete cascade,
  reason           public.report_reason not null,
  details          text check (char_length(details) <= 1000),
  status           public.report_status not null default 'open',
  handled_by       uuid references auth.users (id) on delete set null,
  handled_at       timestamptz,
  resolution_note  text check (char_length(resolution_note) <= 1000),
  ip_hash          text,
  created_at       timestamptz not null default now(),
  constraint content_reports_one_target check (num_nonnulls(review_id, story_id) = 1)
);
create unique index content_reports_one_per_review on public.content_reports (reporter_id, review_id)
  where reporter_id is not null and review_id is not null;
create unique index content_reports_one_per_story on public.content_reports (reporter_id, story_id)
  where reporter_id is not null and story_id is not null;
create index content_reports_queue_idx on public.content_reports (status, created_at);

-- ---------------------------------------------------------------------------
-- Rating aggregates (maintained by trigger in 0009)
-- ---------------------------------------------------------------------------
create table public.rating_aggregates (
  target_key      text primary key check (target_key ~ '^(poi:|destination:)[0-9a-f-]{36}$' or target_key = 'company'),
  target_type     public.review_target not null,
  destination_id  uuid references public.destinations (id) on delete cascade,
  poi_id          uuid references public.pois (id) on delete cascade,
  review_count    integer not null default 0,
  verified_count  integer not null default 0,
  rating_avg      numeric(3, 2),
  dist_1          integer not null default 0,
  dist_2          integer not null default 0,
  dist_3          integer not null default 0,
  dist_4          integer not null default 0,
  dist_5          integer not null default 0,
  recommend_pct   numeric(5, 2),          -- share of ratings >= 4
  aspect_avgs     jsonb not null default '{}'::jsonb,
  best_month      smallint check (best_month between 1 and 12),
  best_month_n    integer,
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Photos attached to any content (exactly one owner per row)
-- ---------------------------------------------------------------------------
create table public.media_attachments (
  id                     uuid primary key default gen_random_uuid(),
  media_id               uuid not null references public.media (id) on delete cascade,
  destination_id         uuid references public.destinations (id) on delete cascade,
  poi_id                 uuid references public.pois (id) on delete cascade,
  guide_id               uuid references public.guides (id) on delete cascade,
  itinerary_template_id  uuid references public.itinerary_templates (id) on delete cascade,
  review_id              uuid references public.reviews (id) on delete cascade,
  story_id               uuid references public.stories (id) on delete cascade,
  role                   text not null check (role in ('hero', 'gallery', 'inline', 'cover', 'review_photo')),
  position               smallint not null default 0,
  created_at             timestamptz not null default now(),
  constraint media_attachments_one_owner check (
    num_nonnulls(destination_id, poi_id, guide_id, itinerary_template_id, review_id, story_id) = 1)
);
create index media_attachments_media_idx on public.media_attachments (media_id);
create index media_attachments_destination_idx on public.media_attachments (destination_id, position) where destination_id is not null;
create index media_attachments_poi_idx on public.media_attachments (poi_id, position) where poi_id is not null;
create index media_attachments_guide_idx on public.media_attachments (guide_id, position) where guide_id is not null;
create index media_attachments_template_idx on public.media_attachments (itinerary_template_id, position) where itinerary_template_id is not null;
create index media_attachments_review_idx on public.media_attachments (review_id, position) where review_id is not null;
create index media_attachments_story_idx on public.media_attachments (story_id, position) where story_id is not null;

create trigger reviews_updated_at before update on public.reviews
  for each row execute function private.set_updated_at();
create trigger review_responses_updated_at before update on public.review_responses
  for each row execute function private.set_updated_at();
create trigger stories_updated_at before update on public.stories
  for each row execute function private.set_updated_at();
