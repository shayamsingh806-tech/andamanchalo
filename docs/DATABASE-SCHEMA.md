# Database Schema

**Status:** implemented in Phase 1 (`supabase/migrations/`, one domain per file) · **Target:** Supabase Postgres 17
**Companion:** [PHASE-0-PLAN.md](PHASE-0-PLAN.md)

This was the Phase 0 design. The notation below is DDL-like so it can be reviewed; the migrations are the source of truth. Where the migrations differ from the draft, the list below says so.

### Changes made while writing the migrations (Phase 1)

- **No PostGIS.** Locations are plain `lat`/`lng` `double precision` columns (range-checked, both-or-neither) with a btree index, and distances use `private.haversine_km()`. At our scale (hundreds of places) this is enough, and it lets the whole schema run in the in-process test database (PGlite), so RLS tests need no Docker or hosted project. Read every `geography(Point,4326)` below as `lat, lng`.
- **Extensions** live in the `extensions` schema and are referenced fully qualified (`extensions.vector`, `extensions.citext`).
- **Place slugs are globally unique** (`destinations_place_slug_key`), because `/things-to-do/[place]` uses the place slug alone.
- **`redirects`** gained `match_prefix` (a renamed destination redirects its whole subtree) and `auto_created`. `private.add_redirect()` collapses chains and refuses loops.
- **`day_slot`** enum added for itinerary items; **`stories`** gained `edited_at` and `report_count`.
- **Daily posting quotas** are enforced in the database (`private.enforce_ugc_limits`): reviews 10, stories 3, reports 20, votes 100, trips 50, uploads 60 per user per day; staff are exempt. Banned users get `PT403`, over-quota `PT429`.
- **Fixed-window rate limiter** `rate_limit_hit(key, max, window_seconds)` (service role only) backs server-side limits such as sign-in codes.
- **Advisor fixes** (`20261204101000_advisor_fixes.sql`, after the first run of Supabase's database advisors on the hosted dev project):
  - **Split write policies.** The `FOR ALL` write policies on 11 tables are now separate INSERT/UPDATE/DELETE policies, so they are no longer evaluated on every SELECT. Behaviour is unchanged.
  - **Foreign-key indexes.** Every foreign key has an index, partial (`where col is not null`) for the mostly empty "who/which" columns. Account deletions and lead erasures therefore don't scan whole tables.
  - **Tests.** `tests/db/schema.test.ts` asserts both invariants.
  - **By design, still reported:**
    - "RLS enabled, no policy" on the four service-only tables.
    - "SECURITY DEFINER callable" on the RPCs in §5. Each RPC checks the caller's role itself and is covered by the RLS tests.
    - "Unused index" until the site has traffic.

### Changes made in Phase 2 (content pages)

- **Team bylines** (`20261204102000_authors_is_team.sql`): `authors.is_team`. A team byline such as "Andaman Chalo Editorial Team" is described as an `Organization` in structured data, never as a `Person`.
- **No `related_content` RPC.** Related links are scored in TypeScript (`lib/related.ts`: same region, shared place, shared tags, same category, distance when both have coordinates) over the content index that every page already loads from cache. That costs no extra query per page, keeps every page fully static, and is unit-tested. The `private.haversine_km()` formula is mirrored in `haversineKm()`.
- **Typed content seed.** Andaman content lives in `content/seed/andaman/*.ts` (typed against the block schemas), not in SQL. `npm run db:seed` loads it as **drafts**; it is idempotent and never overwrites rows editors have changed. `npm run db:seed -- --publish` also publishes it, and refuses to on a production deployment. Every unverified fact is a `TODO-VERIFY` placeholder, listed in `CONTENT_TODO.md` by `npm run content:todo`.
- **`site_settings.ai_crawlers`** (public row) drives `robots.txt`: `{ "GPTBot": true, ... }`, merged over the default of all allowed. Names are restricted to user-agent characters so a stored value cannot add lines to `robots.txt`.


### Changes made in Phase 3 (search)

Migration `20261204191608_search.sql`.

- **Fusion moved to TypeScript.** `hybrid_search()` became `search_candidates()`. It returns every candidate with its rank in three lists: keyword (FTS, query words OR-ed), fuzzy title (trigram, for typos such as "havlock") and vector (cosine, capped by `p_max_distance` so nonsense queries return nothing). Reciprocal Rank Fusion (k = 60) runs in `lib/search/rrf.ts`, where it is unit-tested and the list weights can change without a migration. With no embedding it is keyword-only, the fallback path.
- **Filters are typed arguments**, not one `jsonb`: types, places, category, month, budget, days and traveller type. "Empty means any": a page with no months or no budget is not excluded by those filters. The category filter applies only to attractions and activities.
- **New columns** on `search_documents`: `kind` (result labels) and `place_ids uuid[]` (every place a guide or itinerary covers; GIN-indexed for the place filter).
- **Document text comes from TypeScript** (`lib/search/document.ts`). It is the same verified text that `llms-full.txt` publishes, so `TODO-VERIFY` placeholders, and FAQs that contain them, are never indexed or quoted by the AI answer.
- **`search_cache` holds two rows per query**: the parsed filters and the answer card, each keyed by `sha256(part + prompt version + normalised query)` and kept for 7 days. Re-indexing a page deletes cached answers that cited it.
- **Child-table triggers** (`private.child_enqueue_embedding`): editing a published page's blocks, FAQs, tags, places or itinerary days queues it for re-indexing, just as editing the page itself does.
- **Worker RPCs** (service role only): `finish_embedding_job()` (retry with backoff 2, 4, 8 and 16 minutes, failed after 5 attempts), `documents_missing_embeddings()` (new pages, or every page after an embedding model change), and `replace_search_chunks()` (swaps a document's chunks in one transaction, skipped if the page changed meanwhile). `claim_embedding_jobs()` also reclaims jobs stuck in `processing` for 15 minutes.
- **`popular_searches()`** (service role only): queries that found results, typed in at least `p_min_sessions` (never below 3) different daily-salted sessions, so a one-off query can't be read back. Scrubbed placeholders such as `[email]` are excluded.

### Changes made in Phase 4 (itinerary builder)

Migration `20261205020514_itinerary_builder.sql`.

- **`leads.trip_snapshot` is size-capped** (`leads_trip_snapshot_size`): an object of at most 256 KB, the same cap as `trips.plan`, so a crafted quote request can't store an oversized payload. Quote leads are inserted by the server with the service role after zod validation, Turnstile (when configured) and rate limits.
- **`site_settings.itinerary_limits`** (private): `{guest_per_hour: 5, user_per_hour: 20}`, AI-generated plans per hour. 0 turns AI plans off for that group; the quick planner (no AI) still works.
- **The engine's road factor is a constant** (`ROAD_FACTOR` in `lib/itinerary/geo.ts`), not read from the `itinerary` setting, because the same engine runs in the browser while the traveller edits. The setting stays reserved for later tuning.
- **Plans are stored as validated JSON** (`lib/itinerary/schema.ts`, `v: 1`): days of items that reference `pois` and `transfer_routes` by id, plus custom notes. Saving snapshots the engine's estimated times into the plan so shared links and PDFs match the editor. Shared trips are read through `get_shared_trip()`, which returns only the share fields.

### Changes made in Phase 5 (reviews and stories)

Migration `20261205065641_reviews_stories.sql`.

- **Column-level reads on `reviews` and `stories`.** `anon` and `authenticated` can select only the columns pages need, so `select *` is refused: list the columns. The AI screen, abuse hashes (`ip_hash`, `ua_hash`) and the verification note are hidden; moderators read them through **`ugc_moderation_info(p_kind, p_ids)`**, which returns the screen, flags, risk and note, the author's approved and rejected counts, and how many accounts posted from the same keyed IP hash in the last 90 days (the IP-cluster flag in the queue). `rejection_reason` stays readable so authors see why.
- **Author foreign keys** `reviews_author_fkey`, `stories_author_fkey` and `user_badges_profile_fkey` point at `profiles`, so the API can embed the author (`author:profiles!reviews_author_fkey(...)`).
- **Automatic "Verified traveller".** `verify_reviews_for_user()` marks a user's unverified reviews `booking_match` (confirmed or completed booking) or `lead_match` (a won lead from their account or sign-in email). It runs when a review is written and when a lead or booking changes. Manual verification by an admin (with a note) is never overwritten.
- **Badges and trust.** `refresh_contributor()` keeps `top_contributor` (10+ published reviews and stories) and `verified_traveller` (a published, verified review) in step with the content. `trust_level` rises by one per published item up to 5 and is never lowered automatically; admins set it by hand. Auto-approval (off by default, `site_settings.auto_approve = {enabled, min_trust_level: 3}`) reads it.
- **Triggers compare old and new values.** `update of <column>` triggers don't fire when a BEFORE trigger changes the column, so an author's edit (which sends a post back to `pending`) left the rating aggregate and badges stale. `reviews_after_update`, `reviews_contributor_update` and `stories_contributor_update` use `when (old.* is distinct from new.*)` instead.
- **`similar_ugc(p_kind, p_id, p_threshold, p_limit)`** (moderators and service role): trigram similarity against other reviews or stories, flagging near-duplicates and same-author reposts for the pre-screen and the queue.
- **`get_story_trip(p_story_id)`**: the share id, title and day count of the trip linked to a published story, only while its owner keeps it shared.
- **New photos go back to moderation.** `media_attachments_resubmit` sends an approved or rejected review or story back to `pending` when its author attaches a photo. Users can't set `media.uploaded_by` (it defaults to `auth.uid()`).

### Changes made in Phase 6 (admin panel)

Migration `20261205122217_admin_panel.sql`. Content, redirects, media, leads and settings already had the policies the panel needs (§6), so most of the panel writes through row-level security. The migration adds:

- **Lead status history.** `leads_status_logged` (after update, only when `status` changes) writes a `lead_activities` row of kind `status_change` with the old and new status and `auth.uid()` as the actor. The history is complete whether the change came from the inbox, a script or SQL. Notes and contact records (`note`, `email`, `whatsapp`, `call`) are inserted by the inbox; only admins can read or write them.
- **`admin_search_insights(p_days, p_limit)`** (editors; invoker rights, so the `search_logs` policy still applies). Returns JSON with:
  - totals: searches, sessions, zero-result searches, clicks and average latency;
  - AI answer outcomes by status;
  - the top queries, and the queries that returned nothing;
  - searches per day, counted on India time.

  `search_logs` already holds scrubbed queries and daily salted session hashes, so nothing personal is exposed.
- **`admin_stale_content(p_months)`** (editors). Lists three kinds of item:
  - fact blocks (map and gallery blocks are left out);
  - FAQs;
  - transfer routes.

  An item is listed when it is flagged `needs_verification`, was never verified, or was last verified more than `p_months` ago. Each row comes with the page that owns it.
- **`admin_list_staff()` and `admin_find_user(p_email)`** (admins; definer, because they read `auth.users` emails): the team screen. Lookup is by exact email, ignoring case and surrounding spaces. Roles still change only through `admin_set_role()`, which refuses to remove your own admin role.
- **Who edited a page.** `stamp_editor` (before insert or update on `destinations`, `pois`, `guides`, `itinerary_templates`):
  - sets `created_by` on insert and keeps it from then on;
  - sets `updated_by` to `auth.uid()`, so a client can't attribute an edit to someone else.

  The service role and migrations (no `auth.uid()`) keep the values they pass.
- **Two public settings**, inserted empty and never overwriting a saved value:
  - `whatsapp = {number}`;
  - `analytics = {ga4_id, clarity_id}`.

  The site reads them first and falls back to `NEXT_PUBLIC_WHATSAPP_NUMBER` / `NEXT_PUBLIC_GA4_ID` / `NEXT_PUBLIC_CLARITY_ID`.
- **Redirects are cached, not looked up per request.** The site loads the whole `redirects` table once into its data cache (refreshed when an editor saves a redirect or content changes). It matches in TypeScript (`lib/data/redirect-rules.ts`):
  - an exact match first, then the longest prefix;
  - chains are followed, and loops are dropped.

  This runs only for URLs that no page answers. `resolve_redirect()` stays for scripts and tests. Hit counting is not wired up yet.

### Changes made in Phase 7 (trust, legal, privacy)

Migration `20261205130439_privacy_maintenance.sql`.

- **`run_privacy_maintenance()`** (service role only; called daily by `/api/jobs/maintenance`). It applies the retention periods in the privacy policy and returns how many rows each step changed:
  - clears `ip_hash` and `ua_hash` older than 90 days on reviews, stories, content reports, leads and the AI request log;
  - deletes `rate_limits` rows older than a day and `search_logs` older than 13 months;
  - anonymises leads older than `site_settings.privacy.lead_retention_months` (unset or null = keep them). The name becomes "Anonymised", the email `anonymised-<id prefix>@example.invalid`; phone, message, account link and IP hash are cleared; `anonymised_at` is set. Already-anonymised leads are skipped, so running it twice changes nothing.
- **Purging a hash isn't an edit.** The `updated_at` triggers on reviews, stories and leads now compare rows without their hash columns, so the job doesn't change "last updated" dates (sitemaps, page metadata). The story embedding trigger is split into insert/delete and update triggers, and the update one ignores hash-only changes, so the job doesn't queue embedding work.
- **A `privacy` setting** (`{lead_retention_months}`, not public), edited in **Admin → Settings → Privacy**.
- **Account deletion and export use existing pieces.** Deleting an account deletes the `auth.users` row, which cascades as designed in §3 (leads and reports keep the row with `user_id` set to null). Photo files are removed from storage by the server first. The export is the existing `export_my_data()`.
- **Partners** (`partners`, from Phase 1) now have an admin screen; no schema change.

---

## 1. Conventions

- **Schemas.** App tables live in `public`, with RLS enabled on **every** table and deny-by-default. Helper functions used inside policies live in a `private` schema, which the API does not expose. They are `SECURITY DEFINER`, `STABLE`, `set search_path = ''`.
- **Keys and times.** Primary keys are `uuid default gen_random_uuid()`. Times are `timestamptz`. `updated_at` is maintained by a `set_updated_at()` trigger.
- **Money.** Money is integer rupees (`*_inr int`) plus `currency char(3) default 'INR'` where it may change later.
- **Slugs.** `check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')`.
- **Locations.** Locations are `lat`/`lng` columns (see above). They are used for maps, distance-based related content and travel-time estimates.
- **Rich text.** Rich text is Tiptap JSON (`jsonb`). Plain text for search is extracted in TypeScript.
- **Block validation.** Structured block data is validated by zod in the app. It can optionally also be validated by `pg_jsonschema` in the database.
- **Policy performance.** Policies use `(select auth.uid())` and `(select private.has_any_role(...))` so that Postgres evaluates each once per statement.

### Extensions
`vector` (pgvector), `pg_trgm`, `unaccent`, `citext` (PostGIS dropped, see above). Optional: `pg_cron` (cleanup jobs), `pg_jsonschema`.

### Enums
```
app_role            : user | moderator | editor | admin
content_status      : draft | in_review | published | archived
moderation_status   : pending | approved | rejected | removed
destination_kind    : country | region | place
poi_kind            : attraction | activity
poi_category        : beach | museum | historical_site | viewpoint | island | nature | wildlife |
                      cave | waterfall | park | market | water_sport | dive | snorkel | trek |
                      cruise | show | other
time_of_day         : sunrise | morning | afternoon | sunset | evening | night
traveller_type      : solo | couple | honeymoon | family | friends | group
budget_level        : budget | mid | luxury
trip_pace           : relaxed | balanced | packed
block_type          : quick_answer | key_facts | best_time | how_to_reach | getting_around |
                      where_to_stay | what_to_expect | tips | key_takeaways | rich_text |
                      table | gallery | map
transfer_mode       : ferry_govt | ferry_private | flight | road | boat
review_target       : destination | poi | company
review_verification : none | lead_match | booking_match | manual
report_reason       : spam | offensive | personal_data | fake | off_topic | other
report_status       : open | actioned | dismissed
lead_status         : new | contacted | quoted | won | lost
lead_source         : itinerary_quote | contact_form | place_enquiry | whatsapp_click
search_entity       : destination | poi | guide | itinerary_template | story
job_status          : pending | processing | done | failed
ai_feature          : search_parse | search_answer | itinerary | moderation | embeddings
```

---

## 2. Entity-relationship overview

```
destinations (country → region → place, self-FK parent_id)
   ├──< pois (attraction | activity)                          ──< poi_tags >── tags
   ├──< transfer_routes (from/to destination)
   ├──< guide_destinations >── guides                         ──< guide_tags
   └──< itinerary_templates ──< itinerary_template_items >── pois / transfer_routes

content_blocks · faqs · media_attachments  ─(exactly one owner)─►  destination | poi | guide | itinerary_template
media ──< media_attachments (also review | story owners)
authors ──< (author_id, fact_checked_by_id) on destinations/pois/guides/itinerary_templates

auth.users ─1:1─ profiles ─1:1─ profile_private
          ─1:N─ user_roles, user_badges
          ─1:N─ trips, reviews, review_votes, stories, content_reports
reviews ──1:1── review_responses ; reviews ──< review_votes ; reviews ──< media_attachments
stories ──< story_destinations, story_pois ; stories ──< media_attachments
leads ──< lead_activities ; leads >── trips (snapshot) ; bookings (stub) >── leads
rating_aggregates (one row per reviewed target)

search_documents ──< search_chunks (embeddings)
embedding_jobs · search_cache · search_logs · ai_requests · rate_limits
site_settings · redirects · partners · audit_log · email_log
```

---

## 3. Tables

### 3.1 Identity & roles

```
profiles                                   -- public profile; created by trigger on auth.users insert
  id               uuid pk references auth.users(id) on delete cascade
  username         citext unique not null  check (username ~ '^[a-z0-9_]{3,30}$')
  display_name     text not null           check (char_length(display_name) between 1 and 60)
  avatar_media_id  uuid null references media(id) on delete set null
  bio              text null               check (char_length(bio) <= 500)
  home_city        text null
  country_code     char(2) null
  trust_level      smallint not null default 0     -- raised by moderation history; drives auto-approve later
  is_banned        boolean not null default false
  created_at, updated_at

profile_private                            -- never public
  user_id          uuid pk references auth.users(id) on delete cascade
  phone            text null
  marketing_opt_in boolean not null default false
  consent_version  text null, consent_at timestamptz null
  updated_at

user_roles
  user_id          uuid references auth.users(id) on delete cascade
  role             app_role not null
  granted_by       uuid null references auth.users(id), granted_at timestamptz default now()
  primary key (user_id, role)

user_badges
  user_id          uuid references auth.users(id) on delete cascade
  badge            text not null check (badge in ('top_contributor','verified_traveller','local_expert','early_member'))
  awarded_at       timestamptz default now()
  primary key (user_id, badge)
```

A trigger on `auth.users` insert creates `profiles` (with a generated username), `profile_private` and `user_roles('user')`.

Roles are deliberately **not** a column on `profiles`. Users may update their own profile, so a role column there would let them change their own role. Roles are changed only through the admin RPC `admin_set_role()`.

### 3.2 Editorial content

Every editorial entity (`destinations`, `pois`, `guides`, `itinerary_templates`) shares this **common column set**:
```
  id uuid pk, slug text not null, name/title text not null,
  display_name     text null        -- first-mention entity name, e.g. "Havelock Island (Swaraj Dweep)"
  alt_names        text[] default '{}'   -- schema alternateName (e.g. 'Swaraj Dweep')
  same_as          text[] default '{}'   -- schema sameAs (Wikipedia/Wikidata/official URLs)
  summary          text null              -- card + meta fallback
  quick_answer     text null              -- 40–60 words (app-validated)
  body             jsonb null             -- Tiptap doc
  hero_media_id    uuid null → media
  -- SEO overrides (null = auto-generated from fields)
  seo_title        text null check (char_length(seo_title) <= 60)
  seo_description  text null check (char_length(seo_description) <= 155)
  canonical_path   text null
  og_media_id      uuid null → media
  noindex          boolean not null default false
  -- E-E-A-T
  author_id            uuid null → authors
  fact_checked_by_id   uuid null → authors
  content_updated_at   timestamptz null    -- "Last updated"; set on meaningful edits, not typo fixes
  sources          jsonb not null default '[]'   -- [{title,url,publisher,accessed_at}]
  -- workflow
  status           content_status not null default 'draft'
  published_at     timestamptz null
  created_by, updated_by uuid null → auth.users
  created_at, updated_at                   -- updated_at = sitemap lastmod
```

```
authors                                    -- editorial bylines (E-E-A-T); may link to a user account
  id uuid pk, slug text unique not null, name text not null
  profile_id       uuid null unique references auth.users(id) on delete set null
  photo_media_id   uuid null → media
  job_title        text null               -- e.g. "PADI Course Director"
  credentials      text[] default '{}'
  bio              jsonb null
  location         text null               -- e.g. "Lives on Havelock"
  same_as          text[] default '{}'     -- LinkedIn, Instagram, etc.
  is_team          boolean not null default false  -- team byline: JSON-LD Organization, not Person (Phase 2)
  is_active        boolean default true
  created_at, updated_at

destinations  (common columns +)
  kind             destination_kind not null
  parent_id        uuid null references destinations(id) on delete restrict
  location         geography(Point,4326) null
  bounds           jsonb null              -- map bbox
  default_zoom     smallint null
  iso_code         text null               -- country/region code
  timezone         text null default 'Asia/Kolkata'
  sort_order       int default 0
  travel_speed_kmph numeric(5,1) null      -- itinerary engine: typical road speed on this island
  check ((kind='country' and parent_id is null) or (kind<>'country' and parent_id is not null))
  unique nulls not distinct (parent_id, slug)
  -- trigger: region's parent must be a country, place's parent must be a region

pois  (common columns +)                   -- attractions AND activities: one FK target for
                                           -- reviews, trips, search and galleries
  kind             poi_kind not null
  category         poi_category not null
  destination_id   uuid not null references destinations(id) on delete restrict   -- a place
  area             text null               -- e.g. "Radhanagar", used for clustering
  location         geography(Point,4326) null
  duration_min_minutes  int null, duration_max_minutes int null
  best_time_of_day time_of_day[] default '{}'
  best_months      smallint[] default '{}' -- 1..12
  opening_hours    jsonb null              -- {mon:[["09:00","17:00"]], ..., notes, todo_verify}
  closed_weekdays  smallint[] default '{}' -- 0=Sun..6=Sat
  price_min_inr    int null, price_max_inr int null, price_note text null
  requires_booking boolean null
  permit_required  boolean null, permit_note text null
  requires_swimming boolean null
  min_age          smallint null
  kid_friendly, elderly_friendly, mobility_friendly  boolean null
  flight_buffer_hours smallint null        -- e.g. 24 for scuba: no flying within N h after
  operator_info    jsonb null              -- activities: operators/meeting point (TODO-VERIFY)
  -- unique slugs: attractions are global (/attractions/[slug]); activities are per place
  unique (slug) where kind='attraction'                       (partial unique index)
  unique (destination_id, slug) where kind='activity'         (partial unique index)

guides  (common columns +)
  category         text not null           -- best-time | how-to-reach | budget | permits | packing | ...
  reading_minutes  smallint null
  primary_destination_id uuid null → destinations
  unique (slug)
guide_destinations (guide_id, destination_id) pk both

itinerary_templates  (common columns +)    -- editorial sample itineraries
  days             smallint not null check (days between 1 and 21)
  traveller_types  traveller_type[] default '{}'
  budget_level     budget_level null
  est_cost_min_inr int null, est_cost_max_inr int null    -- TODO-VERIFY
  region_id        uuid not null → destinations
  unique (slug)
itinerary_template_items
  id uuid pk, template_id uuid not null → itinerary_templates on delete cascade
  day smallint not null, slot text not null check (slot in ('morning','afternoon','evening'))
  position smallint not null
  poi_id uuid null → pois, transfer_route_id uuid null → transfer_routes
  custom_title text null, notes text null, start_time time null, duration_minutes int null
  check (num_nonnulls(poi_id, transfer_route_id, custom_title) >= 1)
  unique (template_id, day, slot, position)

transfer_routes                            -- ferries/flights/roads between places (all facts TODO-VERIFY)
  id uuid pk
  from_destination_id uuid not null → destinations, to_destination_id uuid not null → destinations
  mode             transfer_mode not null
  operator_names   text[] default '{}'
  duration_min_minutes int null, duration_max_minutes int null
  price_min_inr int null, price_max_inr int null
  departures       jsonb null              -- indicative schedule
  booking_url      text null
  buffer_minutes   int not null default 60 -- itinerary engine: check-in/boarding buffer
  notes            text null
  verified_at      timestamptz null, needs_verification boolean not null default true
  sources          jsonb not null default '[]'
  status           content_status not null default 'draft'
  created_at, updated_at
  check (from_destination_id <> to_destination_id)

content_blocks                             -- fact blocks with per-block verification (AEO/GEO)
  id uuid pk
  destination_id | poi_id | guide_id | itinerary_template_id   uuid null (FK, on delete cascade)
  check (num_nonnulls(destination_id, poi_id, guide_id, itinerary_template_id) = 1)
  block_type       block_type not null
  position         smallint not null
  heading          text null               -- question-style H2, e.g. "How do I reach Havelock from Port Blair?"
  data             jsonb not null          -- zod-validated per block_type
  verified_at      timestamptz null
  verified_by      uuid null → auth.users
  needs_verification boolean not null default true    -- true while any TODO-VERIFY remains
  sources          jsonb not null default '[]'
  created_at, updated_at

faqs
  id uuid pk
  destination_id | poi_id | guide_id | itinerary_template_id  (same exactly-one rule)
  question         text not null, answer text not null   -- 2–4 sentences (app-validated)
  position         smallint not null
  verified_at timestamptz null, needs_verification boolean default true
  created_at, updated_at

tags
  id uuid pk, slug text unique not null, name text not null
  kind text not null check (kind in ('interest','feature','audience'))
  -- interests seed: beaches, scuba-snorkelling, adventure, history, nature, food, photography, relaxation
destination_tags (destination_id, tag_id) pk · poi_tags (poi_id, tag_id) pk
guide_tags (guide_id, tag_id) pk · itinerary_template_tags (itinerary_template_id, tag_id) pk

media
  id uuid pk
  bucket           text not null check (bucket in ('media-public','ugc-pending','ugc-public'))
  path             text not null, unique (bucket, path)
  variants         jsonb not null default '{}'   -- {avif:{640:path,...}, webp:{...}}
  width int, height int, blur_data_url text null
  alt_text         text not null check (char_length(alt_text) between 5 and 250)   -- required
  caption text null, credit text null, credit_url text null, license text null
  is_stock         boolean not null default false     -- flagged in admin (E-E-A-T)
  origin           text not null check (origin in ('editorial','review','story','avatar'))
  visibility       text not null default 'private' check (visibility in ('private','public'))
  uploaded_by      uuid null → auth.users
  created_at

media_attachments
  id uuid pk, media_id uuid not null → media on delete cascade
  destination_id | poi_id | guide_id | itinerary_template_id | review_id | story_id   (exactly one)
  role text not null check (role in ('hero','gallery','inline','cover','review_photo'))
  position smallint not null default 0
```

### 3.3 User-generated content

```
reviews
  id uuid pk
  user_id          uuid not null references auth.users(id) on delete cascade
  target_type      review_target not null
  destination_id   uuid null → destinations, poi_id uuid null → pois
  check ( (target_type='destination' and destination_id is not null and poi_id is null)
       or (target_type='poi'         and poi_id is not null and destination_id is null)
       or (target_type='company'     and destination_id is null and poi_id is null) )
  rating           smallint not null check (rating between 1 and 5)
  rating_value, rating_experience, rating_safety, rating_staff, rating_cleanliness
                   smallint null check (… between 1 and 5)
  title            text not null check (char_length(title) between 3 and 120)
  body             text not null check (char_length(body) between 50 and 5000)
  tips             text null check (char_length(tips) <= 1000)
  visited_month    date not null check (extract(day from visited_month) = 1)
  traveller_type   traveller_type not null
  -- moderation (privileged columns: never user-writable)
  status           moderation_status not null default 'pending'
  ai_screen        jsonb null, ai_flags text[] default '{}', ai_risk numeric(4,3) null
  rejection_reason text null
  moderated_by uuid null, moderated_at timestamptz null
  verification     review_verification not null default 'none'
  verified_lead_id uuid null → leads, verified_booking_id uuid null → bookings
  verification_note text null, verified_by uuid null
  helpful_count    int not null default 0   -- maintained by trigger
  report_count     int not null default 0
  -- anti-abuse (pseudonymous; purged after 90 days)
  ip_hash text null, ua_hash text null
  published_at timestamptz null, edited_at timestamptz null
  created_at, updated_at
  -- one review per user per item
  unique (user_id, poi_id)         where target_type='poi'          (partial)
  unique (user_id, destination_id) where target_type='destination'  (partial)
  unique (user_id)                 where target_type='company'      (partial)

review_responses                           -- owner/management public reply (one per review)
  review_id uuid pk → reviews on delete cascade
  responder_id uuid not null → auth.users
  body text not null check (char_length(body) between 2 and 3000)
  created_at, updated_at

review_votes                               -- "Helpful"
  review_id uuid → reviews on delete cascade, user_id uuid → auth.users on delete cascade
  created_at, primary key (review_id, user_id)

stories
  id uuid pk
  user_id          uuid not null → auth.users on delete cascade
  slug             text unique not null
  title            text not null check (char_length(title) between 5 and 120)
  excerpt          text null
  cover_media_id   uuid null → media
  body             jsonb not null           -- Tiptap; rendered server-side, sanitised
  trip_start date null, trip_end date null, check (trip_end is null or trip_end >= trip_start)
  trip_id          uuid null → trips on delete set null   -- optional itinerary
  status, ai_screen, ai_flags, ai_risk, rejection_reason, moderated_by, moderated_at  (as reviews)
  seo_title, seo_description (nullable overrides)
  ip_hash, ua_hash, published_at, created_at, updated_at
story_destinations (story_id, destination_id) pk · story_pois (story_id, poi_id) pk

content_reports
  id uuid pk
  reporter_id      uuid null → auth.users on delete set null   -- null = guest (Turnstile-verified)
  review_id uuid null → reviews on delete cascade, story_id uuid null → stories on delete cascade
  check (num_nonnulls(review_id, story_id) = 1)
  reason report_reason not null, details text null check (char_length(details) <= 1000)
  status report_status not null default 'open'
  handled_by uuid null, handled_at timestamptz null, resolution_note text null
  ip_hash text null, created_at
  unique (reporter_id, review_id) / (reporter_id, story_id)   (partial, where reporter_id not null)

rating_aggregates                          -- maintained by trigger on reviews.status changes
  target_key       text pk                 -- 'poi:<uuid>' | 'destination:<uuid>' | 'company'
  target_type review_target, destination_id uuid null, poi_id uuid null
  review_count int, verified_count int
  rating_avg numeric(3,2), dist_1 .. dist_5 int
  recommend_pct numeric(5,2)               -- share of ratings >= 4
  aspect_avgs jsonb                        -- {value:4.3, safety:4.6, ...}
  best_month smallint null, best_month_n int null   -- powers the "Based on N verified reviews…" block
  updated_at
```

### 3.4 Trips, leads, bookings

```
trips
  id uuid pk
  owner_id         uuid not null → auth.users on delete cascade   -- guests keep drafts in localStorage
  title            text not null check (char_length(title) between 1 and 120)
  inputs           jsonb not null           -- zod TripInputs (dest, dates, travellers, type, budget,
                                            --   interests, pace, special needs)
  plan             jsonb not null           -- zod TripPlan v1: days → items {poi_id|transfer_route_id|custom,
                                            --   slot, start_time, duration_min, travel_min_from_prev, notes}
  plan_version     smallint not null default 1
  poi_ids          uuid[] not null default '{}'   -- trigger-derived from plan (analytics, joins)
  generated_by     text null check (generated_by in ('ai','greedy','manual','template'))
  source_template_id uuid null → itinerary_templates
  share_id         text unique null         -- random 12-char nanoid; set when sharing enabled
  is_shared        boolean not null default false
  created_at, updated_at

leads                                      -- PII; admin-only
  id uuid pk
  user_id          uuid null → auth.users on delete set null
  name text not null, email citext not null, phone text null, whatsapp_opt_in boolean default false
  travel_start date null, travel_month date null, days smallint null
  adults smallint not null default 2, children smallint not null default 0
  traveller_type traveller_type null, budget_level budget_level null, budget_inr int null
  message text null
  trip_id uuid null → trips on delete set null
  trip_snapshot jsonb null                 -- frozen copy of the itinerary at quote time
  source lead_source not null, source_path text null, utm jsonb null
  status lead_status not null default 'new'
  assigned_to uuid null → auth.users
  consent_version text not null, consent_at timestamptz not null   -- DPDP notice accepted
  ip_hash text null
  anonymised_at timestamptz null
  created_at, updated_at

lead_activities
  id uuid pk, lead_id uuid not null → leads on delete cascade
  actor_id uuid null, kind text not null check (kind in ('status_change','note','email','whatsapp','call'))
  from_status lead_status null, to_status lead_status null, note text null, created_at

bookings                                   -- stub for the future provider layer (TBO etc.)
  id uuid pk, user_id uuid null → auth.users on delete set null, lead_id uuid null → leads
  provider text not null, provider_ref text null
  status text not null check (status in ('pending','confirmed','cancelled','completed'))
  service_date date null, amount_inr int null, currency char(3) default 'INR'
  payload jsonb null, created_at, updated_at
```

### 3.5 Search & AI

```
search_documents                           -- one row per published, indexable entity
  id uuid pk
  entity_type search_entity not null, entity_id uuid not null, unique (entity_type, entity_id)
  url              text not null
  title text not null, summary text null, body_text text null
  destination_id uuid null, region_id uuid null      -- filter: place
  category text null                                 -- filter: category
  months smallint[] default '{}'                     -- filter: month
  traveller_types traveller_type[] default '{}'      -- filter: traveller type
  budget_min_inr int null, budget_max_inr int null   -- filter: budget
  duration_days smallint null, duration_minutes int null   -- filter: duration
  tags text[] default '{}'
  location geography(Point,4326) null
  rating_avg numeric(3,2) null, image_path text null
  tsv tsvector generated always as (
        setweight(to_tsvector('app_en', coalesce(title,'')),'A') ||
        setweight(to_tsvector('app_en', coalesce(summary,'') || ' ' || array_to_string(tags,' ')),'B') ||
        setweight(to_tsvector('app_en', coalesce(body_text,'')),'C')) stored
                                           -- app_en = english config + unaccent
  content_hash text not null               -- skip re-embedding unchanged content
  indexed_at timestamptz not null default now()

search_chunks                              -- semantic search units
  id uuid pk, document_id uuid not null → search_documents on delete cascade
  chunk_index smallint not null, content text not null
  embedding vector(1024) not null, embedding_model text not null
  unique (document_id, chunk_index)

embedding_jobs                             -- queue fed by triggers on content tables
  id bigserial pk
  entity_type search_entity not null, entity_id uuid not null
  action text not null check (action in ('upsert','delete'))
  status job_status not null default 'pending'
  attempts smallint not null default 0, last_error text null
  run_after timestamptz not null default now(), created_at, updated_at
  unique (entity_type, entity_id) where status = 'pending'      (partial: dedupe)

search_cache                               -- 7-day AI answer cache
  query_hash text pk                       -- sha256(normalized query + filters + prompt/model version)
  normalized_query text not null, parsed_filters jsonb null
  result_refs jsonb not null, answer jsonb null      -- {text, citations:[{n, url, title}]}
  model text null, created_at, expires_at timestamptz not null

search_logs                                -- anonymised: no user_id, no raw IP
  id bigserial pk, created_at
  normalized_query text not null           -- emails/phone numbers scrubbed before insert
  parsed_filters jsonb null
  result_count int not null, zero_results boolean generated always as (result_count = 0) stored
  ai_status text not null check (ai_status in ('ok','cached','timeout','error','rate_limited','disabled'))
  latency_ms int null
  session_hash text null                   -- sha256(daily salt + ip + ua): cannot link across days
  clicked_entity_type search_entity null, clicked_entity_id uuid null

ai_requests                                -- cost & reliability log for every model call
  id bigserial pk, created_at
  feature ai_feature not null, provider text not null, model text not null
  input_tokens int null, output_tokens int null, cache_read_tokens int null
  latency_ms int null, status text not null, error_code text null, stop_reason text null
  user_id uuid null, ip_hash text null

rate_limits                                -- Postgres fallback when Upstash isn't configured
  key text not null, window_start timestamptz not null, count int not null default 0
  primary key (key, window_start)
```

### 3.6 Site operations

```
site_settings
  key text pk, value jsonb not null, is_public boolean not null default false
  updated_by uuid null, updated_at
  -- keys: whatsapp_number, business (legal name/address/phone/email/licences), ai_crawlers
  --   {GPTBot:true, OAI-SearchBot:true, ClaudeBot:true, PerplexityBot:true, Google-Extended:true},
  --   auto_approve {enabled:false, min_trust_level:3}, analytics {ga4_id, clarity_id},
  --   search_limits {guest_per_hour:20, user_per_hour:60},
  --   itinerary_limits {guest_per_hour:5, user_per_hour:20}, itinerary {road_factor:1.3} (reserved)
  -- env vars give defaults; non-secret settings here override them. Secrets never stored here.

redirects
  id uuid pk, from_path text unique not null, to_path text not null
  status_code smallint not null default 301 check (status_code in (301,302,308))
  auto_created boolean not null default false   -- true = created by the slug-change trigger
  hits int not null default 0, last_hit_at timestamptz null
  created_by uuid null, created_at
  check (from_path <> to_path)

partners                                   -- trust badges: licences, associations, partners
  id uuid pk, kind text not null check (kind in ('licence','association','partner','award'))
  name text not null, registration_no text null   -- TODO-VERIFY
  logo_media_id uuid null → media, url text null
  position smallint default 0, is_active boolean default true, created_at, updated_at

audit_log                                  -- append-only; UPDATE/DELETE blocked by trigger
  id bigserial pk, created_at
  actor_id uuid null, action text not null, entity_type text not null, entity_id text null
  diff jsonb null

email_log
  id bigserial pk, created_at
  template text not null, to_hash text not null       -- recipient hashed, not stored plain
  related_type text null, related_id uuid null
  provider_id text null, status text not null, error text null
```

---

## 4. Indexes (beyond PKs and the unique constraints above)

| Table | Index | Purpose |
|---|---|---|
| destinations | `(kind, status)`, `gist(location)`, `gin(name gin_trgm_ops)` | listing, map/nearby, autocomplete |
| pois | `(destination_id, kind, status)`, `gist(location)`, `gin(best_months)`, `gin(name gin_trgm_ops)` | place pages, itinerary candidates, nearby |
| guides / itinerary_templates | `(status, published_at desc)` | listings, sitemaps |
| content_blocks / faqs / media_attachments | partial btree on each owner FK + `position` | ordered fetch per page |
| content_blocks | `(verified_at)` where `needs_verification or verified_at is not null` | stale-content report |
| reviews | `(poi_id, status, created_at desc)`, `(destination_id, status, created_at desc)`, `(status, created_at)` (moderation queue), `(user_id)`, `gin(body gin_trgm_ops)` (duplicate detection), `(ip_hash)` | listing, queue, abuse clusters |
| stories | `(status, published_at desc)`, `(user_id)` | |
| review_votes | `(user_id)` | "my votes" |
| trips | `(owner_id, updated_at desc)`, `gin(poi_ids)` | My Trips, analytics |
| leads | `(status, created_at desc)`, `(email)` | inbox, verification match |
| search_documents | `gin(tsv)`, `gin(title gin_trgm_ops)`, `(entity_type)`, `(destination_id)`, `(region_id)`, `gin(months)`, `gin(traveller_types)`, `gin(tags)` | hybrid search, filters, suggest |
| search_chunks | `hnsw (embedding vector_cosine_ops) with (m=16, ef_construction=64)` | semantic search |
| embedding_jobs | `(status, run_after)` | worker claim |
| search_logs | `(created_at desc)`, `(normalized_query, created_at)` where `zero_results` | insights, content gaps |
| search_cache | `(expires_at)` | cleanup |
| ai_requests | `(created_at desc)`, `(feature, created_at)` | cost dashboard |
| redirects | covered by `unique(from_path)` | |
| every table with a foreign key | `<table>_<column>_fk_idx`, partial `where <column> is not null` when the column is usually empty | fast deletes of referenced rows (accounts, leads, media), and lookups by owner |

---

## 5. Functions, RPCs and triggers

**Policy helpers** (`private`, `SECURITY DEFINER`, `search_path = ''`, `STABLE`):
- `private.has_any_role(roles app_role[]) → boolean`. Admin passes every check.
- `private.is_entity_public(destination_id, poi_id, guide_id, itinerary_template_id) → boolean`. Checks that the owning entity is published. Used by `content_blocks`, `faqs` and `media_attachments`.

**Public RPCs** (`public`, exposed through PostgREST):

| RPC | Security | Purpose |
|---|---|---|
| `search_candidates(p_query, p_embedding vector(1024) null, p_types, p_place_ids, p_category, p_month, p_budget_max_inr, p_days, p_traveller, p_max_distance)` | invoker | Keyword, fuzzy-title and vector candidate ranks with filters applied; RRF runs in `lib/search/rrf.ts`. With `p_embedding = null` it runs keyword-only (the fallback path). Replaces the planned `hybrid_search` (see "Changes made in Phase 3"). |
| `search_suggest(p_query text, p_limit int = 8)` | invoker | Title prefix, word start, alternate name or close trigram match. No AI. |
| `popular_searches(p_days, p_limit, p_min_sessions)` | invoker, service role only | Anonymised top queries for the search box. |
| ~~`related_content(entity_type, entity_id, max int = 6)`~~ | n/a | Not created. Related links are computed in `lib/related.ts` from the cached content index (see "Changes made in Phase 2"). |
| `get_shared_trip(p_share_id text)` | definer | Returns the trip only if `is_shared`. Prevents enumerating trips. |
| `moderate_review(id, decision, reason)` / `moderate_story(...)` | definer | Moderator or admin only. Sets status, publishes or rejects, writes `audit_log`, makes approved photos public. |
| `respond_to_review(id, body)` | definer | Editor or admin. |
| `set_review_verification(id, kind, note)` | definer | Admin. Manual "Verified traveller" with a note. |
| `admin_set_role(user_id, role, grant bool)` | definer | Admin. Audited. |
| `rate_limit_hit(key, max, window_seconds)` | definer | Atomic upsert. Returns allowed, remaining and reset time. |
| `claim_embedding_jobs(batch int)` | definer, service role only | `FOR UPDATE SKIP LOCKED`; reclaims jobs stuck in `processing` for 15 minutes. |
| `finish_embedding_job` / `documents_missing_embeddings` / `replace_search_chunks` | service role only | Search worker helpers (Phase 3). |
| `export_my_data()` | definer | JSON of the caller's profile, reviews, stories, trips, votes and leads. |

Account deletion runs in a server route with the service role, because `auth.admin.deleteUser` needs it. It removes the user's storage objects, and leads are unlinked and scheduled for anonymisation.

**Triggers:**
- `set_updated_at` on all mutable tables.
- `on_auth_user_created` creates `profiles`, `profile_private` and `user_roles('user')`.
- `slug_redirect`: when a published entity's slug or parent changes, it inserts `redirects(old_path → new_path)` and rewrites older redirects that pointed at `old_path`, so redirect chains collapse to a single 301.
- `enqueue_embedding`: content insert or update (published, or unpublished/archived) inserts into `embedding_jobs` (upsert or delete).
- `*_enqueue_embedding` on `content_blocks`, `faqs`, the tag tables, `guide_destinations` and `itinerary_template_items`: a change re-indexes the published page it belongs to.
- `reviews_after_change`: refreshes `rating_aggregates`; `review_votes` keep `helpful_count`; `content_reports` keep `report_count`.
- `reviews_before_update` / `stories_before_update`: when a non-staff user edits content, it resets `status = 'pending'` and sets `edited_at`.
- `trips_derive_poi_ids` extracts `poi_ids` from `plan`.
- `audit_*` on content, moderation, roles, settings and redirects writes to `audit_log`. `audit_log_block_mutations` rejects UPDATE and DELETE.
- `destination_hierarchy_check` enforces country → region → place.

**Scheduled jobs** (`pg_cron` or the `/api/jobs/maintenance` cron):
- Expire `search_cache`.
- Delete `rate_limits` older than 1 day.
- Null out `ip_hash` and `ua_hash` older than 90 days.
- Delete `search_logs` older than 13 months.
- Anonymise leads that are unlinked and older than N months (N to be decided).

---

## 6. Row Level Security

RLS is enabled on every table. With no policy there is no access, except for the **service role**, which bypasses RLS and is used only in server code (`lib/supabase/admin.ts`, `import "server-only"`).

Legend:
- **pub** = row is published (`status='published' and published_at <= now()`), or for UGC, approved
- **own** = `user_id = (select auth.uid())`
- **E** = editor or admin, **M** = moderator or admin, **A** = admin

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| destinations, pois, guides, itinerary_templates | anon/auth: **pub** · E: all | E | E | A |
| itinerary_template_items, transfer_routes | pub parent / pub · E: all | E | E | A |
| content_blocks, faqs | `is_entity_public(...)` · E: all | E | E | E |
| tags, `*_tags`, guide_destinations | all | E | E | E |
| authors | `is_active` · E: all | E | E | A |
| media | `visibility='public'` · own uploads · M/E: all | auth (own, origin ≠ editorial) · E | E (alt/caption/credit) | E · own while pending |
| media_attachments | parent visible (public entity / approved UGC / own) | E · own (review/story owner) | E | E · own |
| profiles | all (public fields only by design) | — (trigger) | own (**column grants**: username, display_name, avatar_media_id, bio, home_city, country_code) | — (account deletion route) |
| profile_private | own · A | — (trigger) | own | — |
| user_roles | own · A | — (RPC) | — | — (RPC) |
| user_badges | all | — (service) | — | — |
| reviews | **pub** · own (any status) · M | auth: own, `status='pending'`, `verification='none'` (**column grants** limit insertable columns) | own (**column grants**: content fields only; trigger resets to pending) · status only via RPC | own · A |
| review_responses | review is pub · E | — (RPC) | — (RPC) | A |
| review_votes | own | own, and review is pub and not own (policy subquery) | — | own |
| stories | pub · own · M | own, `status='pending'` | own (content cols; trigger resets) | own · A |
| story_destinations, story_pois | story visible | story owner · E | — | story owner · E |
| content_reports | M | auth: `reporter_id = uid` (guests go through a server action) | M | — |
| rating_aggregates | all | — (trigger) | — | — |
| trips | own | own | own | own |
| leads, lead_activities | A | — (server action, after Turnstile and rate limit) | A | A |
| bookings | own · A | — (service) | — | — |
| search_documents, search_chunks | all (only published content is ever indexed) | — (service) | — | — |
| search_logs, ai_requests | A · E | — (service) | — | — |
| embedding_jobs, search_cache, rate_limits, email_log | — | — | — | — |
| site_settings | `is_public` · A | A | A | A |
| redirects | all | E | E | E |
| partners | `is_active` · A | A | A | A |
| audit_log | A | — (triggers only) | blocked | blocked |

**Column-level privileges** back up the row policies. Example for `reviews`:
```sql
revoke insert, update on public.reviews from anon, authenticated;
grant insert (target_type, destination_id, poi_id, rating, rating_value, rating_experience,
              rating_safety, rating_staff, rating_cleanliness, title, body, tips,
              visited_month, traveller_type) on public.reviews to authenticated;
grant update (rating, rating_value, rating_experience, rating_safety, rating_staff,
              rating_cleanliness, title, body, tips, visited_month, traveller_type)
  on public.reviews to authenticated;
-- user_id gets its default from a BEFORE INSERT trigger (= auth.uid());
-- status / verification / helpful_count / ai_* can only change via SECURITY DEFINER RPCs.
```

**Representative policies:**
```sql
create policy reviews_select on public.reviews for select to anon, authenticated
  using ( status = 'approved'
          or user_id = (select auth.uid())
          or (select private.has_any_role('{moderator}')) );

create policy reviews_insert on public.reviews for insert to authenticated
  with check ( user_id = (select auth.uid()) and status = 'pending' and verification = 'none' );

create policy reviews_update_own on public.reviews for update to authenticated
  using ( user_id = (select auth.uid()) ) with check ( user_id = (select auth.uid()) );

create policy pois_public_read on public.pois for select to anon, authenticated
  using ( (status = 'published' and published_at <= now())
          or (select private.has_any_role('{editor}')) );
```

### Storage buckets

| Bucket | Public | Who writes | Rules |
|---|---|---|---|
| `media-public` | yes | editors (admin uploads) | images only, 10 MB |
| `ugc-pending` | **no** | authenticated users, into their own folder `<uid>/...` (`storage.foldername(name)[1] = auth.uid()::text`) | jpeg/png/webp/heic, 8 MB, max 6 per review; moderators read through signed URLs |
| `ugc-public` | yes | service role only | on approval: re-encoded with `sharp` (EXIF/GPS stripped), variants generated, copied here, `media.visibility='public'` |

### RLS test matrix (`tests/rls`, runs in Phase 1 onward)
1. Anon cannot read draft or archived content, pending reviews or stories, any trip, leads, profile_private or logs.
2. User A cannot read B's trips, private profile, pending reviews or leads. A cannot update B's review, and cannot set their own `status`, `verification`, `helpful_count` or role.
3. A user cannot vote on their own review, cannot vote twice, and cannot review the same item twice.
4. A moderator can approve or reject through the RPC but cannot edit content entities or read leads.
5. An editor can create and publish content but cannot change roles or read leads. An admin can do all of these.
6. A shared trip is readable only through `get_shared_trip` with the correct `share_id`.
