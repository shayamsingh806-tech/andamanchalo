# Phase 0: Plan

**Status:** draft, waiting for your approval · **Date:** 2026-12-04
**Companion doc:** [DATABASE-SCHEMA.md](DATABASE-SCHEMA.md) (tables, relations, indexes, RLS)
**Spec:** [../PROMPT.md](../PROMPT.md)

No application code has been written. This document explains how the project will be built and lists the decisions I need from you before Phase 1.

---

## 1. Decisions I need from you

`PROMPT.md` still has `{{ }}` placeholders. Until you answer, the defaults below apply. Every placeholder value also goes into `CONTENT_TODO.md`.

| # | Decision | My default | Why it matters |
|---|---|---|---|
| 1 | Brand name | **Andaman Chalo** (from the folder name) | Used in logo, schema `Organization`, OG images and emails. The name is Andaman-specific, which is fine for launch. If you go worldwide later you may want an umbrella brand. |
| 2 | Domain | None. Read from `NEXT_PUBLIC_SITE_URL` | Canonicals, sitemaps, OG and `llms.txt` need the real domain before launch. |
| 3 | Tagline | "Plan smarter trips, trusted by real travellers" | Home hero, meta description, schema `slogan`. |
| 4 | Colours / fonts | The palette in §7 | Design tokens are set in Phase 1. |
| 5 | Business details | All `TODO-VERIFY` | Trust pages render placeholders. A pre-deploy check (§9) blocks a production build while critical placeholders remain. |
| 6 | Supabase setup | **A hosted dev project in Mumbai (`ap-south-1`)**, with a separate prod project later | There is no Docker on this Mac, so the local Supabase stack cannot run. You can install Docker or OrbStack instead. A Supabase connector is available in this session, so I can create or inspect projects, but only with your OK. |
| 7 | AI model | `AI_MODEL=claude-opus-5-5` for every feature. Optional `AI_MODEL_FAST` for the high-volume calls (search query parsing, answer card, review pre-screen); by default it equals `AI_MODEL` | Cost. Opus 5.5 costs $4 / $20 per million input/output tokens; Haiku 5.5 costs $0.10 / $0.50. I'll keep Opus 5.5 everywhere unless you choose otherwise. |
| 8 | Embeddings | **Voyage AI** (switchable to OpenAI `text-embedding-3-small`) | Both are stored at **1024 dimensions**, so switching providers needs no schema change, only a re-embed. Both bill per token. |
| 9 | Primary host | **Vercel, region `bom1` (Mumbai)**, with Netlify kept working through `netlify.toml` and the OpenNext adapter | Next 16 Cache Components and on-demand revalidation are best supported on Vercel. Netlify parity is checked with a smoke deploy in Phase 1. |
| 10 | Map tiles | OSM public tiles behind `NEXT_PUBLIC_MAP_TILE_URL` | OSM's tile policy does not cover heavy commercial traffic. Before traffic grows, switch to a tile provider such as MapTiler or Stadia, or self-host. That is a paid service, so I'll ask first. |
| 11 | Port Blair naming | "**Port Blair (Sri Vijaya Puram)**". Ross Island → "Ross Island (Netaji Subhas Chandra Bose Dweep)" | Port Blair was officially renamed in 2024. Travellers still search "Port Blair", so it stays first and the slug stays `port-blair`. Please confirm. |
| 12 | Account deletion & user content | Delete the user's trips, votes, reviews, stories and photos. Keep leads as business records, unlinked from the account and then anonymised after N months | DPDP Act right to erasure. Please confirm with a lawyer. |
| 13 | Reporting a review as a guest | Allowed, protected by Turnstile and a rate limit | Lower friction. The alternative is login-only. |
| 14 | Package manager | npm (pnpm is not installed) | |

---

## 2. Architecture

```
Browser ──► CDN (Vercel / Netlify) ──► Next.js 16 App Router (Node runtime)
              │                          │
              │  static HTML + RSC       ├─ Content routes: prerendered (generateStaticParams)
              │  cached by tag           │     + "use cache" / cacheTag / cacheLife
              │                          │     read with a COOKIE-LESS anon Supabase client
              │                          │     (RLS ⇒ only published rows are readable)
              │                          ├─ Dynamic islands: auth state, Add-to-trip, forms
              │                          │     (client components / Suspense holes)
              │                          ├─ Route handlers: search, itinerary stream,
              │                          │     PDF, .ics, jobs, revalidate webhook
              │                          └─ Server actions: forms, admin CRUD, moderation
              ▼
       Supabase (ap-south-1)
         Postgres 17: pgvector · pg_trgm · unaccent · citext · (pg_cron)
         Auth: email OTP + Google (custom SMTP via Resend)
         Storage: media-public · ugc-pending (private) · ugc-public
       External (server-only): Anthropic · Voyage/OpenAI embeddings · Resend
                               · Turnstile verify · Upstash (optional)
```

### Rendering rules that keep pages static and fast
1. **Never call `cookies()` or `headers()` in a shared layout.** Doing so makes every page dynamic and hurts LCP. The header's login state is a small client island.
2. Content reads go through `lib/data/*`. Each function is `"use cache"` with a `cacheTag` such as `poi:<id>`, `destination:<id>` or `nav`. On publish, admin server actions call `revalidateTag()` or `updateTag()`. A secret-protected `/api/revalidate` webhook handles edits made directly in Supabase.
3. Every content page body is a React Server Component. Maps, carousels and "Add to itinerary" are progressive enhancements, and everything they show is also in the HTML (for example, the map has a list of attractions with coordinates). An automated test in Phase 8 fetches pages with JavaScript disabled.
4. Next 16 renamed `middleware.ts` to `proxy.ts`. It only refreshes the Supabase session on `/account`, `/admin` and `/auth/*`, and applies a small redirect map. Pages that miss a slug check the `redirects` table before calling `notFound()`, so old slugs 301 without a per-request lookup.
5. Images are resized once at upload with `sharp` into 640/1024/1600 px AVIF and WebP, plus a tiny blur placeholder. `next/image` uses a custom loader that points at those files, so there is no per-request optimisation bill.

### AI design (grounded, cheap, fails safe)

**AI search**
1. **Autocomplete:** a trigram/prefix RPC on titles. No AI, under 50 ms.
2. **On submit, three steps run in parallel:**
   - keyword full-text search
   - query embedding and vector search
   - LLM query parsing into zod-validated filters (place, category, month, budget, duration, traveller_type), with a **4 s timeout**
3. The `hybrid_search()` RPC merges the keyword and vector rankings with Reciprocal Rank Fusion (k = 60) and applies the filters.
4. Results render immediately. The AI answer card streams separately from `/api/search/answer` and uses **only the top-k retrieved documents**. Citations are numbered and map to our URLs. A server-side validator removes any citation that is not in the retrieved set. If the documents don't answer the question, the card says so.
5. Answers are cached for 7 days per normalised query. Rate limits are 20/hour for guests and 60/hour for signed-in users, and both can be changed in settings. With no key, a timeout or an error, search falls back to keyword-only.

**Itinerary**
- The model receives a candidate list from the database: id, name, duration, best time of day, open days, area, coordinates and price range, plus the inter-island transfer routes.
- Structured outputs make it return ids, slots, order and notes only.
- A **deterministic TypeScript engine** then:
  - drops unknown ids
  - computes start times and travel minutes (haversine × road factor ÷ island speed)
  - checks opening days and hours
  - applies a ferry-day buffer, sunrise/sunset slots, and the diving-before-flight rule (`flight_buffer_hours` on the activity, default 24)
  - emits warnings
- The model never decides times or feasibility; the engine does.
- Progress streams as NDJSON events, one per completed day.
- Without AI, a greedy planner (cluster by area, fill slots by best time of day) and manual drag-and-drop mode still work.

**Review and story pre-screen**
- AI structured flags: spam, profanity, personal data, off-topic, promotional links.
- Deterministic checks: link, phone and email regexes, and trigram similarity against recent reviews to catch duplicates.
- The result is stored, and the review stays `pending` until a moderator decides. Auto-approve by trust level can be switched on later.

**Claude API notes** (applied in Phases 3–5)
- `@anthropic-ai/sdk`, server-only, behind `lib/ai/provider.ts`.
- Structured outputs via `output_config.format` from zod schemas. No assistant prefill, because Opus 5.5 rejects it.
- Adaptive thinking with an explicit `effort` per feature: `low` for parsing, answer and moderation; `medium`/`high` for itineraries. Opus 5.5 defaults to `medium`.
- Itinerary calls stream. Every call checks `stop_reason === "refusal"`.
- I'll enable Anthropic's server-side refusal fallback (`fallbacks: "default"`). Tell me if you'd rather not.
- The stable system prompt and per-destination candidate lists use prompt caching.
- Every call logs tokens, latency and status to `ai_requests`, which feeds an admin cost view.

---

## 3. Folder structure

```
andaman-chalo/
├─ app/
│  ├─ (site)/                         # public, static-first; shared header/footer layout
│  │  ├─ layout.tsx  page.tsx         # Home
│  │  ├─ destinations/
│  │  │  ├─ page.tsx
│  │  │  └─ [country]/[region]/
│  │  │     ├─ page.tsx  opengraph-image.tsx
│  │  │     └─ [place]/page.tsx  opengraph-image.tsx
│  │  ├─ things-to-do/[place]/page.tsx
│  │  │  └─ [activity]/page.tsx  opengraph-image.tsx
│  │  ├─ attractions/[slug]/page.tsx  opengraph-image.tsx
│  │  ├─ itineraries/page.tsx  [slug]/page.tsx
│  │  ├─ guides/page.tsx  [slug]/page.tsx
│  │  ├─ stories/page.tsx  [slug]/page.tsx
│  │  ├─ reviews/page.tsx
│  │  ├─ search/page.tsx              # noindex
│  │  ├─ itinerary-builder/page.tsx
│  │  ├─ trip/[shareId]/page.tsx      # noindex
│  │  ├─ team/[author]/page.tsx
│  │  ├─ about/ contact/ how-we-review/ editorial-policy/
│  │  └─ privacy-policy/ terms/ cancellation-refund-policy/ cookie-policy/
│  ├─ (account)/account/              # dynamic, noindex: profile, trips, reviews, stories, data
│  ├─ (auth)/login/  auth/callback/route.ts  auth/confirm/route.ts
│  ├─ admin/                          # dynamic, role-gated, noindex
│  │  ├─ content/ (destinations, pois, guides, itineraries, faqs, authors, media)
│  │  ├─ moderation/ (reviews, stories, reports)
│  │  ├─ leads/  search-insights/  stale-content/  redirects/  settings/  ai-usage/
│  ├─ api/
│  │  ├─ search/route.ts  search/suggest/route.ts  search/answer/route.ts
│  │  ├─ itinerary/generate/route.ts           # NDJSON stream
│  │  ├─ trips/[id]/pdf/route.ts  trips/[id]/ics/route.ts
│  │  ├─ jobs/embeddings/route.ts              # cron + post-publish kick
│  │  ├─ jobs/maintenance/route.ts             # cache expiry, log retention
│  │  ├─ revalidate/route.ts                   # secret webhook
│  │  └─ health/route.ts
│  ├─ sitemap.xml/route.ts  sitemaps/[type]/route.ts   # index + split sitemaps
│  ├─ robots.ts  llms.txt/route.ts  llms-full.txt/route.ts
│  ├─ manifest.ts  icon.tsx  not-found.tsx  error.tsx  global-error.tsx
├─ components/
│  ├─ ui/            # shadcn primitives
│  ├─ layout/        # Header, MegaMenu, MobileNav, Footer, Breadcrumbs, StickyCta, WhatsAppFab, CookieConsent
│  ├─ content/       # place-page blocks (see §4)
│  ├─ search/  itinerary/  reviews/  stories/  account/  admin/
│  └─ seo/           # <JsonLd>, <LastVerified>
├─ lib/
│  ├─ env.ts                      # zod-validated env, server/client split
│  ├─ supabase/                   # browser.ts, server.ts (cookies), static.ts (cookie-less), admin.ts (service role, server-only)
│  ├─ data/                       # cached query functions per entity
│  ├─ seo/                        # metadata.ts, urls.ts, schema/*.ts (zod-validated JSON-LD builders)
│  ├─ content/                    # block schemas (zod), tiptap → HTML/text, TODO-VERIFY detection
│  ├─ ai/                         # provider.ts (interface), anthropic.ts, mock.ts, prompts/, schemas/
│  │  └─ embeddings/              # provider.ts, voyage.ts, openai.ts, mock.ts
│  ├─ search/                     # normalize, parse-query, hybrid, answer, cache, suggest
│  ├─ itinerary/                  # engine, travel-time, constraints, cost, greedy-planner, generate, pdf, ics
│  ├─ reviews/                    # prescreen, verification, aggregates
│  ├─ providers/                  # booking/affiliate layer: types.ts, index.ts, mock/, tbo/, affiliate/
│  ├─ rate-limit/                 # index.ts, upstash.ts, postgres.ts
│  ├─ email/                      # resend.ts, templates/
│  ├─ security/                   # turnstile.ts, headers/csp.ts, hash.ts
│  ├─ media/                      # sharp pipeline, EXIF strip, variants
│  └─ utils/
├─ proxy.ts
├─ supabase/
│  ├─ config.jsonc               # Supabase CLI 3 format
│  ├─ migrations/                 # 0001_extensions … (one domain per file)
│  └─ seed.sql                    # roles + settings only; content seed is TS
├─ content/seed/andaman/          # typed seed data, TODO-VERIFY marked
├─ scripts/                       # seed.ts, content-todo.ts, check-links.ts, validate-jsonld.ts, check-static.ts
├─ tests/
│  ├─ unit/                       # vitest: engine, rrf, schema builders, zod, prescreen rules
│  ├─ db/                         # vitest + PGlite: migrations, RLS matrix, triggers, RPCs, type drift
│  └─ e2e/                        # playwright
├─ public/
├─ docs/                          # this plan, schema, ADRs
├─ PROMPT.md  README.md  CONTENT_TODO.md  .env.example  netlify.toml  vercel.json
```

---

## 4. Component list

**Layout:** `Header` (logo, search box, mega-menu, account menu island), `MegaMenu`, `MobileNav`, `Footer` (trust badges, legal links), `Breadcrumbs` (with JSON-LD), `StickyCta` ("Plan my trip" + WhatsApp), `WhatsAppFab`, `CookieConsent`, `SkipLink`.

**Place page blocks** (fixed order, §4 of the spec):

| # | Component | Shows |
|---|---|---|
| 1 | `PageHero` | H1, hero image (preloaded) |
| 2 | `QuickAnswer` | |
| 3 | `KeyFactsTable` | `LastVerified` |
| 4 | `ThingsToDoGrid` → `PoiCard` | rating, duration, price, `AddToTripButton` |
| 5 | `BestTimeTable` | month-by-month |
| 6 | `HowToReach` | `TransferRouteTable`, `LastVerified` |
| 7 | `WhereToStay` | area tiers, reads hotels and prices from `lib/providers` |
| 8 | `SampleItineraries` | "Customise in builder" |
| 9 | `AttractionMap` | lazy Leaflet, plus a static list fallback |
| 10 | `ReviewsSummary` + `ReviewList` + `StoryTeasers` | |
| 11 | `FaqList` | `<details>` elements, feeds `FAQPage` |
| 12 | `AuthorBox` | author, fact-checker, last updated |
| 13 | `SourcesList` | |
| 14 | `RelatedLinks` | |
| 15 | `StickyCta` | |

**Shared content pieces:** `RichText` (server-rendered Tiptap JSON), `KeyTakeaways`, `TipBox`, `Gallery`, `OriginalDataBlock` (for example "Based on N verified reviews…"), `Pagination`.

**Search:** `SearchBox` (combobox, a11y), `Autocomplete`, `RecentSearches`, `PopularSearches`, `AiAnswerCard` (streaming, citations), `ResultGroups`, `ResultCard`, `SearchFilters`, `TurnIntoItineraryButton`.

**Itinerary:** `TripInputsWizard` (6 steps), `GenerationProgress`, `TripEditor` (dnd-kit), `DayColumn`, `TripItemCard`, `TransferCard`, `SimilarAlternativesSheet`, `PoiPicker` (manual mode), `RouteMap`, `CostSummary`, `TripWarnings`, `SaveTripDialog` (login gate), `ShareMenu` (link, WhatsApp, copy), `DownloadPdfButton`, `AddToCalendarButton`, `QuoteRequestForm`.

**Reviews & stories:** `RatingStars`, `RatingInput`, `RatingBreakdownBars`, `RecommendPercent`, `ReviewCard` (verified badge, photos, owner response), `ReviewSortFilter`, `ReviewForm`, `PhotoUploader` (compress + EXIF strip), `HelpfulButton`, `ReportDialog`, `StoryEditor` (Tiptap), `StoryCard`, `ContributorProfile`, `BadgeChip`.

**Account:** `ProfileForm`, `MyTrips`, `MyReviews`, `MyStories`, `DataExportButton`, `DeleteAccountDialog`.

**Admin:** `AdminShell`, `DataTable`, `EntityForm`, `TiptapBlockEditor` (blocks: quick answer, key facts, table, FAQ, tip box, gallery, map), `SeoPanel` (SERP preview, checklist, schema preview), `MediaLibrary` (alt text required, stock flag), `VerifyFactButton`, `ModerationQueue`, `ModerationDecisionDialog`, `LeadsInbox` (+ CSV export), `SearchInsights`, `StaleContentReport`, `RedirectManager`, `SettingsForm`, `AiUsageReport`.

**Provider layer UI:** `HotelCard`, `CheckPricesButton`, `ActivityOfferCard`. These only read from `lib/providers`; the mock provider is the default.

---

## 5. Routes, pages and structured data

| Route | Render | Data | JSON-LD |
|---|---|---|---|
| `/` | static | featured destinations, itineraries, guides | `Organization`, `WebSite` + `SearchAction` |
| `/destinations/[c]/[r]` and `/[p]` | static, tag revalidated | destination + blocks + pois + faqs + reviews aggregate | `TouristDestination`, `FAQPage`, `BreadcrumbList` |
| `/things-to-do/[p]` | static | activities of a place | `ItemList`, `BreadcrumbList` |
| `/things-to-do/[p]/[a]`, `/attractions/[s]` | static | poi + blocks + faqs + reviews | `TouristAttraction` (+ `AggregateRating`), `FAQPage`, `BreadcrumbList` |
| `/itineraries/[s]` | static | template + items | `TouristTrip` + `ItemList` |
| `/guides/[s]`, `/stories/[s]` | static | guide/story | `Article` → `author: Person` |
| `/team/[author]` | static | author + content | `Person` (`ProfilePage`) |
| `/search`, `/trip/[id]`, `/account/*`, `/admin/*` | dynamic | — | none, `noindex` |

`AggregateRating` and `Review` markup is emitted **only for third-party entities** (attractions and activities), never for our own `Organization`. Google treats ratings a business collects about itself as self-serving and ineligible. Google also shows review stars only for certain schema types, so `TouristAttraction` ratings are valid markup but may not show stars. The helper will carry a code comment saying this.

---

## 6. Environment variables (`.env.example`)

These are the spec's variables plus a few additions, marked ➕.

```
# Site
NEXT_PUBLIC_SITE_URL=                      # e.g. https://www.<domain>  (TODO-VERIFY)
NEXT_PUBLIC_DEFAULT_LOCALE=en-IN           # ➕
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=                 # server only
# AI
AI_PROVIDER=anthropic                      # anthropic | mock
ANTHROPIC_API_KEY=
AI_MODEL=claude-opus-5-5
AI_MODEL_FAST=                             # ➕ optional; defaults to AI_MODEL
AI_TIMEOUT_MS=4000                         # ➕ search parse budget
EMBEDDINGS_PROVIDER=voyage                 # voyage | openai | mock
EMBEDDINGS_API_KEY=
EMBEDDINGS_MODEL=                          # ➕ set in Phase 3
EMBEDDINGS_DIMENSIONS=1024                 # ➕ must match DB column
# Email
RESEND_API_KEY=
RESEND_FROM_EMAIL=                         # ➕ e.g. "Andaman Chalo <hello@domain>"
ADMIN_NOTIFY_EMAIL=
# Contact / analytics
NEXT_PUBLIC_WHATSAPP_NUMBER=               # default; admin setting overrides
NEXT_PUBLIC_GA4_ID=
NEXT_PUBLIC_CLARITY_ID=
GOOGLE_SITE_VERIFICATION=
# Anti-abuse
NEXT_PUBLIC_TURNSTILE_SITE_KEY=            # ➕ renamed from TURNSTILE_SITE_KEY: the browser needs it
TURNSTILE_SECRET_KEY=
IP_HASH_SALT=                              # ➕ pseudonymous IP hashing for logs/abuse clusters
UPSTASH_REDIS_REST_URL=                    # optional; Postgres rate limiter used if empty
UPSTASH_REDIS_REST_TOKEN=
# Jobs / revalidation
CRON_SECRET=                               # ➕ protects /api/jobs/*
REVALIDATE_SECRET=                         # ➕ protects /api/revalidate
# Maps
NEXT_PUBLIC_MAPS_PROVIDER=osm              # osm | google
NEXT_PUBLIC_MAP_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png   # ➕
NEXT_PUBLIC_MAP_ATTRIBUTION=© OpenStreetMap contributors                   # ➕
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=           # ➕ only if provider=google
# Booking / affiliate providers
BOOKING_PROVIDER=mock                      # ➕ mock | tbo | affiliate
TBO_API_URL=
TBO_USERNAME=
TBO_PASSWORD=
```

Google OAuth client credentials are configured in the Supabase dashboard, not in this app. `lib/env.ts` validates everything with zod at boot. A missing optional key turns its feature off instead of crashing the app.

---

## 7. Proposed design system (you left colours/fonts blank)

The palette is inspired by Andaman lagoons and sand, and is meant to look clean and trustworthy.

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `primary` (Lagoon) | `#0E7C86` | buttons, links, focus ring | 4.9:1 on white, passes AA |
| `primary-700` | `#0A5F67` | hover, headings accent | AA |
| `accent` (Coral) | `#F26B4F` | badges, highlights, illustrations | used with dark text only |
| `sand` | `#F7F3EC` | section backgrounds | — |
| `ink` | `#0F172A` | body text | AAA |
| `muted` | `#475569` | secondary text | AA |
| `success` (verified) | `#15803D` | verified badge, "open" | AA |
| `warning` | `#B45309` | itinerary warnings | AA |
| WhatsApp | `#25D366` | WhatsApp button only, with dark icon/text | — |

- **Fonts:** headings use *Plus Jakarta Sans* (600/700) and body text uses *Inter* (variable). Both are self-hosted through `next/font`, so there are no layout shifts and no third-party requests. *Noto Sans* can be added later for Hindi and other scripts.
- **Spacing and shape:** Tailwind's 4 px scale, 12 px card radius, soft shadows, a max reading width of 72ch for long-form text, and 44 px minimum touch targets.
- **Motion:** Framer Motion (`motion`) only inside interactive islands, and it respects `prefers-reduced-motion`.

---

## 8. Risks & mitigations

| Risk | Mitigation |
|---|---|
| **Wrong travel facts** (ferry times, fees, permits change often) | Facts are stored per block with `verified_at`, `sources` and a `needs_verification` flag. "Last verified" is shown on every fact block. There is a 6-month stale report. `scripts/content-todo.ts` regenerates `CONTENT_TODO.md`. A pre-deploy gate fails a production build if critical `TODO-VERIFY` items (business details, legal pages) remain. |
| **AI hallucination** | Itineraries are grounded on database ids, and unknown ids are dropped. The deterministic engine owns times and feasibility. The answer card only cites retrieved documents, a validator removes foreign citations, and a "not in our content" path exists. |
| **AI cost or abuse** | Per-IP and per-user rate limits, a 7-day answer cache, Turnstile on forms, per-feature `effort`, an optional cheaper `AI_MODEL_FAST`, and an `ai_requests` cost log. |
| **Pages accidentally become dynamic**, which hurts LCP and Lighthouse | The no-cookies-in-layout rule, cookie-less data clients, and `scripts/check-static.ts`, which fails CI if a content route isn't prerendered. |
| **CSP vs static pages**: nonce-based CSP forces dynamic rendering | Decided in Phase 1: a tight host allowlist without nonces (`lib/security-headers.ts`). `script-src` needs `'unsafe-inline'` for Next's inline RSC scripts, but only third parties that are actually configured are allowed, and framing, plugins, foreign forms and base URIs are blocked. Revisit hash-based CSP when Next makes it stable. |
| **Netlify parity for Next 16 features** | Vercel is primary. A Netlify smoke deploy in Phase 1 checks ISR and tag revalidation. If a feature lags there, it is documented, and time-based revalidation is the fallback. |
| **RLS mistakes** | RLS is deny-by-default on every table. Column-level `GRANT`s protect privileged columns. Privileged actions go through `SECURITY DEFINER` RPCs with `search_path = ''`. An automated RLS test suite runs as anon, user A, user B, moderator and editor. Supabase security advisors are checked at the end of each phase. |
| **No local Docker** | RLS, trigger and RPC tests run against the real migrations in PGlite (in-process Postgres) with a small Supabase shim (roles, `auth.uid()`, storage tables). A hosted dev project is used for manual testing only; production data is never used for tests. |
| **Fake or abusive reviews** | Login required, Turnstile, rate limits, duplicate-text detection, IP/UA hash clusters in admin, `pending` by default, and no incentives. Honesty rules are published on `/how-we-review`. |
| **Photo privacy** (EXIF GPS) | EXIF is stripped in the browser before upload, and `sharp` re-encodes on the server before anything reaches a public bucket. Unmoderated photos live in a private bucket. |
| **Image-optimisation bills** | Variants are generated once at upload and served through a custom `next/image` loader. |
| **OSM tile usage policy** | Configurable tile URL and attribution. Switch to a tile provider before scale (I'll ask you first). |
| **Lighthouse ≥ 95 with maps, analytics and widgets** | The map loads only when visible. Analytics loads only after consent. Fonts are self-hosted. Content pages ship no heavy client libraries. |
| **Toolchain versions**: `typescript-eslint` supports TypeScript `< 6.1` | The scaffold installed TypeScript 5.9, which is inside that range, so it stays. Next 16.5, React 19, Tailwind 4 and Zod 4 are current. |
| **OTP email deliverability** | Supabase Auth custom SMTP through Resend on your verified domain. This needs DNS access. |
| **Legal compliance** (DPDP Act 2023 + Rules, GDPR basics) | I draft the policies and mark them `TODO-VERIFY`. A lawyer must review them before launch. Consent is recorded on leads. Data export and delete are in `/account`. IP hashes are purged after 90 days. |
| **Scope size** (8 phases) | Each phase is a vertical slice that ends green (build, lint, typecheck, tests) with a commit, so the site stays shippable throughout. |

---

## 9. Phase plan & exit criteria

| Phase | Delivers | Exit check (besides build/lint/typecheck/tests) |
|---|---|---|
| 1 Foundation | Next 16 + TS strict + Tailwind 4 + shadcn; tokens; header/mega-menu/footer; Supabase clients; auth (OTP + Google); **all migrations** from the schema doc; seed script; `.env.example`; `netlify.toml`/`vercel.json` | RLS test suite green for the base tables; empty site deploys on both hosts |
| 2 Content | All content templates (§4 order), blocks, breadcrumbs, related engine, JSON-LD helpers, sitemaps, robots, llms.txt, OG images; Andaman seed (`TODO-VERIFY`) + `CONTENT_TODO.md` | No-JS test shows content; JSON-LD validates against zod; `check-static` passes |
| 3 AI Search | Embedding jobs + worker, hybrid RPC, parse, answer card, cache, limits, fallback, logs | Works with AI key removed (keyword-only); RRF unit tests |
| 4 Itinerary | Wizard, grounded generation + engine, manual mode, dnd editor, map, save/share, PDF, .ics, quote → lead + email + WhatsApp | Engine unit tests (opening days, dive/flight, ferry buffer) |
| 5 Reviews & Stories | Submit, photos, pre-screen, moderation RPCs, verified badge, responses, votes, reports, aggregates | RLS tests for UGC; E2E submit → moderate → visible |
| 6 Admin | All of spec §11 + provider layer (mock, tbo/affiliate stubs) | Role-gating tests |
| 7 Trust & polish | Trust/legal pages, consent, CSP/security headers, WCAG 2.2 AA pass, 404/500, loading/empty states | axe checks clean |
| 8 QA & deploy | Playwright E2E, Lighthouse report, schema validation, link check, README, launch checklist | Definition of done (spec §14) |

---

## 10. Andaman seed plan (Phase 2)

Seed **names and structure only**. Every number (fees, timings, ferry schedules, prices, distances, phone numbers) is `TODO-VERIFY`, and descriptions are marked as drafts for editor review.

- **Destination tree:** India → Andaman and Nicobar Islands → Port Blair (Sri Vijaya Puram), Havelock Island (Swaraj Dweep), Neil Island (Shaheed Dweep), Baratang Island, Ross Island (Netaji Subhas Chandra Bose Dweep).
- **Attraction candidates:** Cellular Jail National Memorial, Corbyn's Cove Beach, Chidiyatapu, Ross Island ruins, Radhanagar Beach, Elephant Beach, Kalapathar Beach, Laxmanpur Beach, Bharatpur Beach, Sitapur Beach, Natural Bridge (Neil), Baratang Limestone Caves, Baratang Mud Volcano, Parrot Island.
- **Activity candidates:** scuba diving (Havelock, Neil), snorkelling, sea walking, glass-bottom boat ride, mangrove kayaking, Cellular Jail light & sound show.
- **Transfer routes:** Port Blair ↔ Havelock ↔ Neil ferries (government and private) and Port Blair ↔ Baratang road. Durations, operators and timings are all `TODO-VERIFY`.
- **Content:** sample itineraries (2/3/5 days); guides (best time, how to reach, budget, permits); 8–12 FAQ questions per place, with answers written as cautious drafts and flagged.

---

## 11. Changes made during Phase 1

- **Database:** no PostGIS (plain `lat`/`lng` + haversine), so the schema runs in PGlite for tests. Details and other schema changes are at the top of [DATABASE-SCHEMA.md](DATABASE-SCHEMA.md).
- **Supabase CLI 3** uses `supabase/config.jsonc` instead of `config.toml`.
- **Database types** are generated offline from the migrations (`npm run db:types`, `scripts/gen-db-types.mts`); a test fails if `lib/supabase/database.types.ts` drifts. `npm run db:types:remote` is the CLI alternative once the hosted project exists.
- **Seed:** `supabase/seed.sql` holds settings and tags; `content/seed/` holds the typed destination tree, applied with `npm run db:seed` (idempotent). Places are seeded as drafts without coordinates.
- **Auth:** email one-time code (6 digits, 10 minutes) with the same email carrying a sign-in link (`/auth/confirm`), plus Google (`/auth/callback`), shown only when `NEXT_PUBLIC_AUTH_GOOGLE=true`. Sign-in code requests are rate-limited per IP and per email.
- **Security headers and CSP** were brought forward from Phase 7 (see §8).
- **Noindex:** every deployment except production (Vercel `VERCEL_ENV`, Netlify `CONTEXT`, or `SITE_ENV`) sends `X-Robots-Tag: noindex` and noindex metadata.
