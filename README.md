# Andaman Chalo

Plan smarter trips, trusted by real travellers. A travel planning site for the
Indian market, starting with the Andaman Islands: AI itinerary builder, hybrid
search, moderated reviews and traveller stories, and an admin panel.

- **Plan and decisions:** [docs/PHASE-0-PLAN.md](docs/PHASE-0-PLAN.md)
- **Database design:** [docs/DATABASE-SCHEMA.md](docs/DATABASE-SCHEMA.md)
- **Facts still to verify:** [CONTENT_TODO.md](CONTENT_TODO.md)

## Stack

Next.js 16 (App Router, Cache Components) · React 19 · TypeScript (strict) ·
Tailwind CSS 4 + shadcn/ui · Supabase (Postgres, Auth, Storage) · Vitest +
PGlite · Playwright · deployed on Vercel (primary, Mumbai `bom1`) and Netlify.

## Run it locally

Requires Node.js 22.12 or newer and npm.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. The site runs without any keys: features whose
keys are missing (sign-in, AI, analytics, WhatsApp) switch themselves off.

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run lint` · `npm run typecheck` | ESLint · TypeScript |
| `npm test` | All tests, including database tests (no Docker needed) |
| `npm run check` | lint + typecheck + tests + build + static check (run before every commit) |
| `npm run check:static` | After a build: every sitemap URL is prerendered, readable without JavaScript, placeholder-free, with valid JSON-LD |
| `npm run check:schema` | After a build: structured data against the schema.org vocabulary and Google's rich-result rules |
| `npm run test:e2e` | Playwright end-to-end tests: builds with mock AI and serves it on port 3500 (see [Quality checks](#quality-checks)) |
| `npm run check:links` | Against a running server: crawl it for broken links, images and #anchors (`-- --base <url>`, `--external`) |
| `npm run lighthouse` | Against a running server: Lighthouse report for six key pages (`-- --base <url>`, `--runs 3`, `--desktop`) |
| `npm run content:todo` | Regenerate the seed section of `CONTENT_TODO.md` |
| `npm run db:push` | Apply `supabase/migrations` and `supabase/seed.sql` to the linked Supabase project |
| `npm run db:seed` | Load the typed content seed (`content/seed`) as drafts into the database in `DATABASE_URL` (add `-- --publish` on dev/preview projects to publish it) |
| `npm run db:grant-admin -- you@example.com` | Make an existing account an admin |
| `npm run db:types` | Regenerate `lib/supabase/database.types.ts` from the migrations |

### How the database tests work

`tests/db` runs every migration inside [PGlite](https://pglite.dev) (Postgres
compiled to WebAssembly) with a small shim for Supabase's roles, `auth.uid()`
and storage tables. The tests then act as anonymous visitors, signed-in users,
moderators, editors and admins to check every row-level security rule,
trigger and RPC. A separate test fails if the generated database types drift
from the migrations.

## Content and SEO

Content pages (destinations, things to do, attractions, guides, itineraries,
team) are prerendered at build time with their full text in the HTML, so search
engines, AI crawlers and visitors without JavaScript all see the content.
Database reads are cached with tags (`lib/data/tags.ts`); publishing a change
refreshes the pages that use it.

| URL | What it is |
|---|---|
| `/sitemap.xml` | Sitemap index, one file per content type under `/sitemaps/`. `lastmod` is when the content last changed. |
| `/robots.txt` | Search engines allowed; AI crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended) follow the `ai_crawlers` site setting, all allowed by default. Anything but production blocks every crawler. |
| `/llms.txt`, `/llms-full.txt` | Key pages with one-line summaries, and the verified text of every page, for AI assistants. |
| `.../opengraph-image-*` | A share image for every page, generated at build time. |
| `/logo.png` | The logo named in structured data. |

**Unverified facts.** Every real-world fact we have not checked yet is a
`TODO-VERIFY:` placeholder. Development shows it as an amber chip; production
hides it everywhere (pages, structured data, meta tags, llms files).
`CONTENT_TODO.md` lists them all.

**Refreshing content changed outside the admin** (a database edit or script):
set `REVALIDATE_SECRET`, then send the cache tags to refresh.

```bash
curl -X POST https://<domain>/api/revalidate -H "Authorization: Bearer $REVALIDATE_SECRET" -H "Content-Type: application/json" -d '{"tags":["content"]}'
```

`content` refreshes everything; `content-index` refreshes lists, sitemaps and
llms files; `site-settings` refreshes `robots.txt`. The endpoint does not exist
while `REVALIDATE_SECRET` is unset.

## Search

One box, in the header and on `/search` (not indexed), that takes plain
questions such as "quiet beaches near Havelock for a family in December".

- **Retrieval** is hybrid: full-text and fuzzy title matches in Postgres, plus
  semantic matches from embeddings (pgvector), fused with Reciprocal Rank
  Fusion (`lib/search/rrf.ts`). Results are grouped into places, things to do,
  itineraries and guides, with filters.
- **AI** (optional) reads filters from the question (place, category, month,
  budget, length, who's travelling) and writes a 2 to 4 sentence answer from
  the top results only, citing them. When our pages don't answer the question
  it says so. Answers are cached for 7 days per normalised query.
- **Fallback.** Without `ANTHROPIC_API_KEY` or `EMBEDDINGS_API_KEY`, or when a
  provider fails or takes longer than `AI_TIMEOUT_MS`, search runs on keywords
  alone and no answer card is shown.
- **Limits.** AI search is limited per hour (20 for guests, 60 for signed-in
  users), set in the `search_limits` site setting. 0 turns AI off. Past the
  limit, search keeps working by keyword.
- **Privacy.** `search_logs` keeps the query with emails and phone numbers
  removed, no user id and no IP; sessions are hashed with a daily salt.
- **Autocomplete** needs no AI: page titles and alternate names, recent
  searches (kept in the browser) and popular searches.

**Keeping the index current.** Publishing or editing a page queues it (database
triggers into `embedding_jobs`). The worker at `/api/jobs/search-index` builds
the page's search document and embeddings. It runs straight after an
`/api/revalidate` call and daily from Vercel Cron (`vercel.json`); on other
hosts, call it on a schedule with `Authorization: Bearer $CRON_SECRET`. It needs
`SUPABASE_SERVICE_ROLE_KEY`, and `CRON_SECRET` for the scheduled call.

```bash
npm run search:index -- rebuild
```

`rebuild` rebuilds every document and embeds what's missing (service role key
needed); `jobs` runs one worker pass; `sql` prints a single SQL statement that
loads the documents without embeddings, for pasting into the Supabase SQL
editor when you have only the anon key.

## Itinerary builder

`/itinerary-builder` plans a trip in six short steps (places, dates, travellers,
budget, pace and interests, needs) and builds it day by day.

- **Grounded AI.** The model only sees our own published stops, transfers and
  places, under short references (`P12`, `T3`, `L1`), never database ids, and
  answers in a zod-checked JSON shape. It picks stops and order. It never sets
  times, prices or distances: anything that looks like one is removed from its
  notes (`lib/itinerary/notes.ts`). Days stream into the page as they are
  written.
- **The engine owns feasibility** (`lib/itinerary/engine.ts`, unit-tested). It
  schedules each day from verified durations, or a planning allowance clearly
  labelled as one, and warns about closed days, ferry check-in buffers,
  no diving within 24 hours of the flight home, packed days, stops on the
  wrong island and months out of season. `repairPlan` fixes what the AI gets
  wrong (missing ferry legs, repeated stops, diving too late, not getting
  back).
- **Without AI** (no key, over the hourly limit or a provider error), the
  quick planner (`lib/itinerary/greedy.ts`) builds the plan instead.
  Travellers can also start from a blank plan or a sample itinerary.
- **Editing.** Drag stops between times of day and days (keyboard works too),
  add, remove or swap for a similar stop, add notes and days, undo. The map
  (Leaflet, OpenStreetMap tiles) shows numbered pins for stops with verified
  coordinates. The plan is kept in the browser until it is saved.
- **Save and share.** Anyone can build a trip; saving needs an account
  (`/account/trips`: rename, duplicate, delete). A share link
  (`/trip/<id>`, not indexed) shows the saved version; the owner can turn it
  off. Export to PDF, `.ics` calendar (one all-day event per day) or Google
  Calendar, or share on WhatsApp.
- **Get this trip quoted** saves a lead with a copy of the trip (service role,
  after validation, rate limits and Turnstile when configured), emails
  `ADMIN_NOTIFY_EMAIL` through Resend when configured, and offers WhatsApp with
  the trip filled in.
- **Limits.** AI plans are limited per hour (5 for guests, 20 for signed-in
  users) in the `itinerary_limits` site setting; 0 turns AI plans off. Saved
  trips are capped at 50 new trips a day per user in the database.

## Reviews and stories

Travellers write reviews of places, attractions, activities and of Andaman
Chalo itself, and longer trip stories (`/stories`). Both need an account and
are read by a moderator before anyone else sees them.

- **Writing.** `/reviews/write?poi=<id>` (or `?destination=`, `?company=1`):
  stars, optional aspect ratings, title, at least 50 characters, month
  visited, who they travelled with, tips and up to 6 photos. One review per
  person per item; editing sends it back to moderation. `/stories/write`:
  title, cover, a rich-text body (Tiptap: headings, bold, italic, lists,
  quotes and links), up to 30 photos, places visited, trip dates and,
  optionally, one of their saved trips (shown while its share link is on).
  Photos are resized and re-encoded in the browser (WebP), which drops EXIF
  data including GPS, and wait in the private `ugc-pending` bucket. The
  server re-encodes them again when they're published.
- **Pre-screen.** After each submission (`lib/moderation/prescreen.ts`):
  rules for links, phone numbers, emails and profanity, a duplicate-text check
  (`similar_ugc`) and, when `ANTHROPIC_API_KEY` is set, an AI check for spam,
  abuse, personal data, off-topic and promotional text. It only adds flags and
  a risk score for the queue, then emails `ADMIN_NOTIFY_EMAIL`. It never
  rejects anything, and it's told that negative opinions are fine.
- **Moderating** (`/admin/moderation`, moderator role). Tabs for reviews,
  stories and reports, each with the pre-screen result, near-duplicates, the
  author's history and a warning when several accounts post from the same
  network. Approve, reject with a reason, or remove; the author is emailed
  the decision through Resend. Approving publishes the photos (copied to
  `ugc-public` and credited to the author, so attraction galleries can use
  them) and refreshes the pages. Moderators can post the owner's public
  response; admins can mark a review verified by hand, with a note.
- **Auto-approval** is off. An admin can turn it on in the moderation page
  for authors with a minimum trust level (default 3, earned one per
  published item); it still needs a clean AI screen.
- **On the site.** Place, attraction and activity pages show the rating
  breakdown, "X% recommend" (4 and 5 stars), aspect averages and the reviews,
  sortable (recent, helpful, highest, lowest) and filterable (traveller type,
  stars). Readers vote "helpful" and report reviews to the queue. Reviews
  are verified automatically when the author has a confirmed booking or a
  won enquiry with us. Place pages link "Real traveller stories from …".
  Author profiles (`/travellers/<username>`) list their reviews, stories and
  badges, and stay out of search until they have 3 published posts.
- **Honesty rules.** We never remove a review for being negative, we don't
  pay for or reward reviews, every rating counts in the average, and anyone
  signed in can review (no gating). Review markup (JSON-LD) is used only on
  attractions and activities; there is none about Andaman Chalo itself.
- **Abuse limits.** Per-user rate limits in the server actions, daily caps in
  the database (10 reviews and 3 stories a day), Turnstile on submit when
  configured, banned accounts refused by the database, and the duplicate and
  IP-cluster signals in the queue.
- **Without the service-role key** submissions and moderation still work,
  but the pre-screen result isn't stored, photos aren't published on
  approval, and authors aren't emailed.

## Admin panel

`/admin`, for staff accounts only (give roles on the Team screen, or the
first admin with `npm run db:grant-admin`). Each screen checks the role on
the server, and row-level security checks it again in the database.

| Screen | Who | What it does |
|---|---|---|
| Content (`/admin/content/<type>`) | Editors | Countries, regions, places, attractions, activities, guides, sample itineraries and authors: list, search, create drafts, edit, publish |
| FAQs (`/admin/faqs`) | Editors | Every FAQ on the site, with duplicates and unverified answers flagged |
| Stale content (`/admin/stale`) | Editors | Facts not verified in 3, 6 or 12 months, or never, linked to where to fix them |
| Redirects (`/admin/redirects`) | Editors | Old URL → new URL (301, 302 or 308; exact or "and everything under it") |
| Search insights (`/admin/insights`) | Editors | Searches per day, top queries, queries with no results, AI answer outcomes |
| Moderation (`/admin/moderation`) | Moderators, editors | Reviews, stories and reports (see above) |
| Leads (`/admin/leads`) | Admins | Quote requests by status (new, contacted, quoted, won, lost), notes and contact log, CSV export |
| Settings (`/admin/settings`) | Admins | WhatsApp number, AI crawler access, review auto-approval, analytics IDs, AI rate limits, how long to keep enquiries |
| Licences & partners (`/admin/partners`) | Admins | Licences and registrations, associations, partners and awards shown on the About page, with logos |
| Team (`/admin/team`) | Admins | Who has which staff role; find an account by email to give it one |

**The page editor** has one tab per part of the page, each saved on its own:

- **Details**: names, summary, quick answer, coordinates, tags and sources.
- **Main text**: a Tiptap editor (headings, lists, links, quotes).
- **Fact blocks**: quick answer, key facts, best time to visit, how to
  reach, getting around, where to stay, what to expect, tips, key takeaways,
  free text, table, image gallery and map. Each fact block has a "last
  verified" date and a "Save and mark verified today" button.
- **FAQs.**
- **Days and stops** (sample itineraries).
- **Images**: hero image, plus alt text and credits for every image.
- **SEO**:
  - slug, title, meta description, canonical, social image and noindex;
  - a live Google result preview and the page's structured data;
  - a checklist: word count, internal links, FAQ count, alt text and verified dates.
- **Publish**: publish or republish, send for review, archive, delete (admins only).

Saving a published page refreshes its cached HTML at once.

**Notes**

- **Redirects** are checked only for URLs no page answers, so a redirect
  can't hide a live page. Chains are followed (up to 10 hops) and loops are
  refused when you save.
- **Slug changes** add a redirect from the old URL automatically.
- **Facts that change** (prices, timings, ferries) belong in fact blocks, not
  the main text, so they carry a verified date and appear on the stale report.
- **Leads export** is a UTF-8 CSV that opens in Excel. Cells that start with
  `=`, `+`, `-` or `@` get a leading `'`, so a traveller's text can't run as
  a formula.
- **Transfer routes** (ferries, flights) have no admin form yet; edit them in
  the Supabase table editor.

### Add a new destination

Everything is done in the admin; no code changes or deploys are needed.

1. **Parent first.** A place belongs to a region (and a region to a
   country). If the region is new, create it under **Content → Regions**
   and publish it.
2. **Create the place** under **Content → Places → New**: name, slug,
   region, summary, quick answer and coordinates (the trip planner and maps
   need them).
3. **Fill in the page**: main text, fact blocks (best time to visit, how to
   reach, getting around…), FAQs, a hero image with alt text, and the SEO
   tab. Mark each fact block verified when you have checked it.
4. **Add its attractions and activities** under **Content → Attractions**
   and **Content → Activities**, each linked to the new place.
5. **Ferries and flights** to and from the place go in the `transfers`
   table (Supabase table editor) until they get an admin form. Without
   them the trip planner can't route to the new place.
6. **Publish.** The place page, its things-to-do page, the sitemaps and
   `llms.txt` refresh at once. Search indexes it straight after you
   publish (the server needs `SUPABASE_SERVICE_ROLE_KEY` for that; the
   nightly job catches anything missed). Check the SEO tab's checklist, and
   run `npm run check:links` against a preview if you changed many links.

### Prices from booking partners

`lib/providers/` gives every booking partner the same interface:
`searchHotels`, `searchActivities`, `searchFlights`, `getPackage` and
`createBooking`. Page components only talk to this interface, so switching to
a live partner is a matter of setting `BOOKING_PROVIDER`.

- **`mock`** (the default) returns clearly labelled demo hotels and prices.
  Place pages show a "Check hotel prices" box using it in development and on
  previews. On the production deployment the box is hidden until a real
  provider is configured, so demo prices never reach travellers.
- **`tbo`** and **`affiliate`** are stubs. They report "not configured" until
  someone with a partner account implements the calls (see the comments in
  each file).
- `/api/offers/hotels` validates the search and allows 30 searches per hour
  per visitor.

## Trust, legal and privacy

**Pages.** About, contact, how we review, editorial policy, privacy policy,
terms, cancellation & refund policy and cookie policy live in
`app/(site)/<page>/page.tsx`. Their titles, dates and review status are in
`lib/trust/pages.ts`. The legal pages are drafts written from what the code
does: a lawyer must review them before launch (see `CONTENT_TODO.md`).
Business details (name, address, phone, registrations, grievance officer)
are in `lib/site.ts`; partner logos are managed in the admin.

**Launch gate.** `npm run build` first runs `scripts/predeploy.mts`. On a
production deploy (`VERCEL_ENV`, Netlify `CONTEXT` or `SITE_ENV` set to
production) it fails while business details, the About story or legal-page
placeholders remain, and lists each one. Other builds only print them.
`ALLOW_LAUNCH_PLACEHOLDERS=1` overrides it for a deliberate soft launch.

**Cookie consent.** With a GA4 or Clarity ID set, first-time visitors see a
banner with equal "Accept analytics" and "Reject analytics" buttons. Nothing
optional loads until they accept. The choice is kept for 180 days in the
`ac_consent` cookie (`lib/consent/consent.ts`). "Cookie settings" in the
footer and on the cookie policy reopens it; rejecting later deletes the
analytics cookies and reloads the page. A browser's Global Privacy Control
signal counts as a rejection. With no analytics IDs there is no banner.

**Data rights.** Signed-in travellers can, from `/account`:

- **Download their data** as JSON (`/account/export`): profile, trips,
  reviews, stories, helpful votes, reports, enquiries, staff roles and a
  list of their uploaded photos.
- **Delete their account.** Photos are removed from storage, then the
  account, which deletes their trips, reviews, stories and votes. Enquiries
  are kept as business records but unlinked. Staff must have their role
  removed first.

**Retention job.** `/api/jobs/maintenance` runs daily from Vercel Cron
(Bearer `CRON_SECRET`; on other hosts, call it from any scheduler). It
calls `public.run_privacy_maintenance()`, which:

- clears hashed IPs and browser types after 90 days;
- deletes rate-limit counters after a day and search records after 13 months;
- anonymises enquiries after the number of months set in
  **Admin → Settings → Privacy** (off until you set it).

## Set up Supabase

**Development project:** `andaman-chalo-dev` (project ref `jnhhtjzroegsspafarxz`,
Mumbai, free plan). All migrations and the seed are applied, and the seeded
pages are published so the dev site has content to show. For a new
environment (for example production), follow the steps below.

1. **Create a project** in the Supabase dashboard, region **South Asia (Mumbai)**.
2. **Link and migrate** (the CLI is a dev dependency):
   ```bash
   npx supabase login
   ```
   ```bash
   npx supabase link --project-ref <your-project-ref>
   ```
   ```bash
   npm run db:push
   ```
3. **Environment.** From Project Settings → API, put the URL, the anon
   (publishable) key and the service role key in `.env.local`. From Project
   Settings → Database, put the session-pooler connection string in
   `DATABASE_URL`. Then load the destination seed:
   ```bash
   npm run db:seed
   ```
4. **Auth URLs** (Authentication → URL Configuration): set the Site URL to your
   production domain and add these redirect URLs for each domain you use
   (localhost, production, and a wildcard for preview deploys):
   `https://<domain>/auth/callback` and `https://<domain>/auth/confirm`.
5. **Sign-in email** (Authentication → Emails): paste
   `supabase/templates/magic-link.html` into both the **Magic link** and
   **Confirm signup** templates. It shows the 6-digit code and a sign-in
   link. Set the email OTP length to 6 and expiry to 600 seconds.
6. **Email delivery.** Supabase's built-in mailer is rate-limited and meant for
   testing. Before launch, configure custom SMTP (Authentication → SMTP), for
   example Resend on your own domain.
7. **Google sign-in (optional).** In Google Cloud, create an OAuth client
   (Web application) with the authorised redirect URI
   `https://<project-ref>.supabase.co/auth/v1/callback`. Paste the client ID
   and secret into Authentication → Sign In / Providers → Google, then set
   `NEXT_PUBLIC_AUTH_GOOGLE=true`.
8. **First admin.** Sign in on the site once, then:
   ```bash
   npm run db:grant-admin -- you@example.com
   ```

## Quality checks

`npm run check` (lint, types, unit and database tests, build, static check)
runs before every commit. The checks below cover what those can't: real
browsers, the live HTML and the running server.

### End-to-end tests

```bash
npm run test:e2e
```

Playwright builds the site, serves it on port 3500 and drives a real
browser through the two key journeys from the spec, plus a page-health
sweep:

| Test | What it does |
|---|---|
| Signed out: search and plan | Searches from the home page, waits for the AI answer, turns the search into an itinerary, builds a plan and checks that saving asks you to log in |
| Search → build itinerary → save → share | The same, then signs in, checks the plan saved itself and shows in My Trips, creates a share link, opens it signed out (page shows, `noindex`), stops sharing and checks the link is gone |
| Submit review → moderate → visible | A traveller reviews an attraction; it isn't public while pending; a moderator approves it in `/admin/moderation`; a signed-out visitor then sees it; the author sees "Published" |
| Page health | Key pages (home, listings, search, builder, login, a 404) load with no console errors, uncaught exceptions or Content-Security-Policy blocks |

**What the test server uses.** Mock AI and embeddings, so no paid calls.
Email, Turnstile, analytics and Upstash are switched off. Everything else,
including the Supabase project, comes from `.env.local`.

**Signed-in tests and the database.** The last two tests need
`SUPABASE_SERVICE_ROLE_KEY`; without it they skip themselves. With it, each
run:

- creates throwaway accounts named `e2e-…@example.com` through the Auth
  admin API;
- signs them in through the app's own `/auth/confirm` route with a link the
  admin API generates, so no email is sent;
- deletes them at the end. That also deletes their trip and review. A
  sweep before and after the run removes accounts left by a run that
  crashed.

Run them against the dev or a staging project, never production. They
refuse to run when `SITE_ENV`, `VERCEL_ENV` or `CONTEXT` is `production`.

**Options**

- **Browser:** run `npx playwright install chromium` once, or set
  `E2E_BROWSER_CHANNEL=chrome` to use the Google Chrome you already have.
- **A deployed preview:** `E2E_BASE_URL=https://… npm run test:e2e`.
  The signed-in tests then need the key of that deployment's Supabase
  project.
- **Reuse a running test server:** `E2E_REUSE_SERVER=1`. `E2E_PORT`
  changes the port.
- **Reports:** `playwright-report/` (open with `npx playwright show-report`).
  Failed tests keep a trace and a screenshot.

### Structured data

- `npm run check:static` checks every JSON-LD block against our own zod
  schemas (`lib/seo/jsonld.ts`).
- `npm run check:schema` checks it again with tools that don't depend on our
  code: the page is read the way a crawler reads it, then Adobe's
  open-source validator checks it against the official schema.org
  vocabulary and Google's rich-result rules. Every type and property must
  exist, and required properties must be present. The vocabulary is
  downloaded from schema.org once and cached.

**Manual spot check** (after each deploy that changes a page template):

1. Open [Google's Rich Results Test](https://search.google.com/test/rich-results)
   and test one live URL of each kind: the home page, a place, an attraction
   (one with reviews if there is one), an itinerary and a guide.
2. Expect **no errors**. "Breadcrumbs" should be detected on every page,
   and "Review snippets" on attractions that have reviews.
3. Paste the same URLs into the [Schema Markup Validator](https://validator.schema.org)
   and expect zero errors and zero warnings.

Two things to know: Google stopped showing FAQ rich results for most sites
in 2023, and retired the sitelinks search box in 2024. The `FAQPage` and
`WebSite` search markup is still valid and can still help other search
engines and AI assistants read the page, so it stays.

### Broken links

```bash
npm run build && npm run start
```
```bash
npm run check:links
```

The crawler starts from the home page and every sitemap URL, then follows
internal links. It reports:

- internal links, images, scripts and stylesheets that don't end in a 2xx;
- links to `#anchors` with no matching id on the target page;
- links that go through a redirect (update them to the final URL).

It doesn't crawl into `/admin`, `/account` or `/api`; it only checks that
links to them answer. Add `--external` to request each external link once
too (404/410 fail; bot blocks and timeouts are listed for a look by hand).
Use `--base <url>` for a preview or the live site.

### Lighthouse

```bash
npm run lighthouse -- --runs 3 --desktop
```

Audits the home page, a place, a things-to-do page, an attraction, an
itinerary and a guide with Lighthouse's mobile preset (and desktop with
`--desktop`). It fails if the home, place or things-to-do page scores below
95 in any category on mobile (spec §14). HTML reports and a summary go to
`reports/lighthouse/` (git-ignored).

Previews and local builds send `noindex`, which caps the SEO score, so the
script leaves SEO out and says so. To measure SEO locally, build in
production mode with mock AI:

```bash
SITE_ENV=production ALLOW_LAUNCH_PLACEHOLDERS=1 NEXT_PUBLIC_SITE_URL=http://localhost:3000 AI_PROVIDER=mock EMBEDDINGS_PROVIDER=mock npm run build
```
```bash
SITE_ENV=production AI_PROVIDER=mock EMBEDDINGS_PROVIDER=mock npm run start
```

Latest results: [docs/LIGHTHOUSE-REPORT.md](docs/LIGHTHOUSE-REPORT.md).
Scores from a laptop are a guide; after launch, run it against the live URL
and watch the field data in Search Console.

## Deploy

The site runs on Vercel (primary) or Netlify from the same code. Both build
with `npm run build`, which first runs the launch gate.

### Before the first deploy

1. **A production Supabase project**, separate from the dev one. Follow
   [Set up Supabase](#set-up-supabase). Load the seed without `--publish`
   (`npm run db:seed`) so editors review and publish each page themselves.
2. **Clear the launch blockers.** The build refuses to deploy production
   while business details, the About story or legal placeholders remain
   (`npm run build` lists them; `CONTENT_TODO.md` section 1 explains each).
   `ALLOW_LAUNCH_PLACEHOLDERS=1` overrides this for a deliberate soft
   launch.
3. **Make the secrets.** Run this three times, once each for `CRON_SECRET`,
   `REVALIDATE_SECRET` and `IP_HASH_SALT`:
   ```bash
   openssl rand -hex 32
   ```
4. **Run the checks** locally: `npm run check` and `npm run test:e2e`.

### Environment variables

`.env.example` documents every variable. For production:

| Group | Variables | Notes |
|---|---|---|
| Site | `NEXT_PUBLIC_SITE_URL` | The final domain, e.g. `https://www.example.com`. Canonical links, sitemaps and share links use it. |
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Production project. The service-role key is a secret. |
| AI and search | `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_MODEL_FAST`, `EMBEDDINGS_PROVIDER`, `EMBEDDINGS_API_KEY` | Without them the site falls back to keyword search and the quick planner. |
| Email | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `ADMIN_NOTIFY_EMAIL` | Lead and moderation notifications. |
| Abuse | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `IP_HASH_SALT` | `IP_HASH_SALT` is required in production. |
| Jobs | `CRON_SECRET`, `REVALIDATE_SECRET` | The daily jobs don't run without `CRON_SECRET`. |
| Optional | `NEXT_PUBLIC_WHATSAPP_NUMBER`, `NEXT_PUBLIC_AUTH_GOOGLE`, `NEXT_PUBLIC_GA4_ID`, `NEXT_PUBLIC_CLARITY_ID`, `GOOGLE_SITE_VERIFICATION`, maps, `UPSTASH_*`, `BOOKING_PROVIDER` | WhatsApp, the GA4 and Clarity IDs, and AI crawler access can also be set in **Admin → Settings**. |

`NEXT_PUBLIC_*` values and `GOOGLE_SITE_VERIFICATION` are built into the
pages, so redeploy after changing them. Previews should point at the dev
Supabase project and leave the analytics IDs blank.

### Vercel

1. **Import.** Push the repository to GitHub, GitLab or Bitbucket. In
   Vercel, choose **Add New → Project** and import it. `vercel.json` sets
   the install and build commands, runs functions in Mumbai (`bom1`, next
   to Supabase) and schedules the two daily jobs.
2. **Environment variables.** Under **Settings → Environment Variables**,
   add the production values for **Production**, and dev-project values
   for **Preview**. Mark the secrets as sensitive.
3. **Deploy.** Vercel sets `VERCEL_ENV=production` on the production
   deployment only, so only it is indexable. Previews send `noindex`.
4. **Domain.** Under **Settings → Domains**, add `www` and the bare domain
   (one redirecting to the other). Set `NEXT_PUBLIC_SITE_URL` to it and
   redeploy.
5. **Daily jobs.** With `CRON_SECRET` set, Vercel calls
   `/api/jobs/search-index` and `/api/jobs/maintenance` every night and
   sends the secret itself. Check **Settings → Cron Jobs** the next day.
6. **Supabase sign-in URLs.** In Supabase (Authentication → URL
   Configuration), set the Site URL to the domain. Add
   `https://<domain>/auth/callback` and `https://<domain>/auth/confirm` to
   the redirect URLs, plus your preview pattern, for example
   `https://*-<team>.vercel.app/**`.

Vercel's free Hobby plan is for personal, non-commercial projects; a
business site needs a paid plan. Check Vercel's current terms before you
launch.

### Netlify

1. **Import.** In Netlify, choose **Add new project** (older dashboards:
   **Add new site**) → **Import an existing project**. `netlify.toml` sets the build command, publish directory and
   Node 22. Netlify installs its Next.js runtime automatically.
2. **Environment variables.** Under **Project configuration** (or **Site
   configuration**) **→ Environment variables**, add them with the Builds and Functions scopes: production
   values for the Production context, dev-project values for Deploy
   Previews.
3. **Deploy.** Netlify sets `CONTEXT=production` on the production deploy
   only, so only it is indexable.
4. **Domain.** Under **Domain management**, add the domain. Set
   `NEXT_PUBLIC_SITE_URL` to it and redeploy.
5. **Daily jobs.** `netlify/functions/job-search-index.mts` and
   `job-maintenance.mts` are Netlify Scheduled Functions that call the job
   endpoints with `CRON_SECRET`, at the same times as on Vercel. They run
   on the published production deploy only. Check their function logs the
   next day.
6. **Function region.** If your plan lets you choose, put functions in
   Mumbai (`ap-south-1`), next to Supabase.
7. **Supabase sign-in URLs** as for Vercel, with a preview pattern like
   `https://deploy-preview-*--<site>.netlify.app/**`.

### Other hosts

Any host that runs Node.js 22 works: `npm ci && npm run build`, then
`npm run start`. Set `SITE_ENV=production` on the live deployment so it is
indexable, and have a scheduler call both job endpoints daily with
`Authorization: Bearer $CRON_SECRET`.

### Check a deploy

Against a preview first, then the live site:

```bash
npm run check:links -- --base https://<domain> --external
```
```bash
npm run lighthouse -- --base https://<domain> --runs 3
```
```bash
E2E_BASE_URL=https://<preview-url> npm run test:e2e
```

Run the end-to-end tests against previews on the dev project only: the
signed-in tests create and delete accounts.

## After launch

A checklist for the first week. Tick items off in a copy of this list.

**Google Search Console**

- [ ] Add the site. A **Domain** property (verified with a DNS TXT record
      at your registrar) covers `www`, the bare domain and http/https. A
      **URL prefix** property can use the meta tag instead: put the code
      in `GOOGLE_SITE_VERIFICATION`, redeploy, then click Verify.
- [ ] **Submit the sitemap:** Indexing → Sitemaps → enter `sitemap.xml` →
      Submit. It lists the per-section sitemaps; check they all show
      "Success".
- [ ] **URL inspection** on the home page and two or three key pages →
      "Request indexing".
- [ ] After a few days: **Pages** (indexed and excluded pages, and why),
      **Enhancements** (Breadcrumbs, Review snippets; no errors) and
      **Core Web Vitals**. The targets are LCP < 2.0 s, CLS < 0.05 and
      INP < 200 ms.
- [ ] Search Console emails indexing problems to the property's owners
      and full users: add anyone who should get them under **Settings →
      Users and permissions**.
- [ ] **Bing Webmaster Tools:** import the property from Search Console,
      which also brings the sitemap.

**Google Analytics 4**

- [ ] Create a GA4 property (time zone India, currency INR) and a **Web**
      data stream for the domain. Copy its Measurement ID (`G-…`).
- [ ] Put the ID in **Admin → Settings → Analytics** (no redeploy), or in
      `NEXT_PUBLIC_GA4_ID` (redeploy).
- [ ] Open the site in a private window: the cookie banner appears.
      **Accept analytics** → you appear in GA4 **Reports → Realtime**.
      **Reject** → nothing loads (no requests to Google in the browser's
      network tab).
- [ ] Admin → Data collection and modification → **Data retention**: set
      it to match the privacy policy.
- [ ] Admin → Product links → **Search Console links**: link the property.
- [ ] Optional: a Microsoft Clarity project, with its ID in
      **Admin → Settings → Analytics**.

**Site and operations**

- [ ] `https://<domain>/robots.txt` allows crawling. A preview URL's page
      source shows `noindex`.
- [ ] The day after launch, the daily jobs ran (Vercel: Settings → Cron
      Jobs; Netlify: the function logs) and **Admin → Search insights**
      shows searches.
- [ ] Rich Results Test and Schema Markup Validator spot checks on live
      URLs (see [Structured data](#structured-data)).
- [ ] `check:links --external` and `lighthouse` against the live domain
      (see [Check a deploy](#check-a-deploy)). Save the Lighthouse summary
      in `docs/LIGHTHOUSE-REPORT.md`.
- [ ] Supabase: custom SMTP for sign-in emails, the production Auth URLs,
      and **Advisors** (security and performance) with no warnings. Decide
      how long backups must be kept, and fill that into the privacy policy.
- [ ] Staff accounts: the first admin (`npm run db:grant-admin`), then
      editors and moderators from **Admin → Team**.
- [ ] Send a test enquiry and a test review on the live site and check
      the notification emails arrive. Then remove the review in **Admin →
      Moderation** and mark the enquiry "lost" in **Admin → Leads**.
- [ ] Every month: the **Stale content** report and `CONTENT_TODO.md`.

## Security

- Row-level security is on for every table; privileged changes go through
  `SECURITY DEFINER` functions that check roles.
- In the app, `SUPABASE_SERVICE_ROLE_KEY` is read only in
  `lib/supabase/admin.ts`, which can't be imported into browser code
  (`server-only`). Outside the app, only the CLI scripts and the E2E test
  setup (`e2e/support/accounts.ts`) use it.
- Every response carries a Content-Security-Policy and other security headers
  (`lib/security-headers.ts`). Third-party services are allowed only when you
  configure them, except Google Analytics and Microsoft Clarity: their
  origins are always allowed so analytics IDs can be set in the admin without
  a redeploy, and their scripts load only after cookie consent.
- Sign-in code requests are rate-limited per IP and per email; posting
  quotas for reviews, stories, reports and uploads are enforced in the
  database.
- Inputs are validated on the server with zod; redirects after sign-in only
  accept same-site paths (`safeNextPath`).
