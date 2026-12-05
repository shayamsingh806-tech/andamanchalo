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
PGlite · deployed on Vercel (primary, Mumbai `bom1`) and Netlify.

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

## Deploy

Set the same environment variables on the host as in `.env.local` (see
`.env.example` for which are secrets). `NEXT_PUBLIC_*` values are built into
the browser bundle, so redeploy after changing them.

- **Vercel:** import the repository. `vercel.json` pins the function region to
  Mumbai (`bom1`). Only the Production environment is indexed by search
  engines; previews send `noindex`.
- **Netlify:** import the repository. `netlify.toml` sets the build and Node
  22; Netlify installs its Next.js runtime automatically. Only the production
  context is indexed.
- **Other hosts:** set `SITE_ENV=production` on the live deployment so it is
  indexable.

## Security

- Row-level security is on for every table; privileged changes go through
  `SECURITY DEFINER` functions that check roles.
- `SUPABASE_SERVICE_ROLE_KEY` is read only in `lib/supabase/admin.ts`, which
  can't be imported into browser code (`server-only`).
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
