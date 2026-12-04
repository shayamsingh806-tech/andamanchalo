# MASTER PROMPT — Travel Website with AI Itinerary Builder, AI Search & Verified Reviews

How to use: Create an empty project folder, save this file inside it as `PROMPT.md`, open Claude Code in that folder and type: `Read PROMPT.md carefully. Start with Phase 0 only: give me the plan, folder structure and database schema, and wait for my approval before writing code.`

Before you start, fill in everything marked `{{ }}` below.

## 0. Project brief (fill these in)

* Brand name: {{BRAND_NAME}}
* Domain: {{https://www.yourdomain.com}}
* Tagline: {{e.g. "Plan smarter trips, trusted by real travellers"}}
* Primary market: Indian travellers + international visitors to India. Worldwide destinations come later.
* Launch destination (seed content): Andaman & Nicobar Islands: Port Blair, Havelock (Swaraj Dweep), Neil (Shaheed Dweep), Baratang, Ross Island.
* Business model: lead generation (enquiry / WhatsApp / "Get a quote"), affiliate links and, later, live booking through a travel API (TBO or similar).
* Brand colours / fonts: {{primary #, secondary #, font}}. If left blank, propose a clean, modern, trustworthy palette.
* Business details for trust pages: {{legal name, address, phone, WhatsApp, email, registration/licence numbers}}

## 1. Your role

You are a senior full-stack engineer and a technical SEO/AEO/GEO specialist. Build a production-ready, fast, mobile-first travel website. Work in phases (Section 12). At the end of every phase:

1. run the build, lint, type-check and tests
2. fix all errors
3. summarise what was done and what is next
4. make a git commit with a clear message

Never invent facts. That means prices, timings, ferry schedules, entry fees, permits, distances or phone numbers. Wherever real data is needed, put a clearly marked placeholder (`TODO-VERIFY:`) and list all of them in `CONTENT_TODO.md`. Wrong travel information destroys trust and rankings.

## 2. Tech stack

* Framework: latest stable Next.js (App Router), TypeScript in strict mode
* Styling/UI: Tailwind CSS + shadcn/ui + lucide-react icons; Framer Motion only for small transitions
* Database/Auth/Storage: Supabase (Postgres, Auth, Storage, Row Level Security on every table)
* Search: Postgres full-text search + `pgvector` for semantic search (hybrid)
* AI: server-side only, behind a provider interface (`/lib/ai/provider.ts`) so the model can be switched with an env var. Default: Anthropic Claude API for generation. Use a separate embeddings provider (e.g. Voyage AI or OpenAI `text-embedding-3-small`), configurable.
* Maps: Leaflet + OpenStreetMap (free); Google Maps optional through an env flag
* Forms/validation: react-hook-form + zod
* Images: `next/image`, AVIF/WebP, Supabase Storage, blur placeholders
* Email: Resend (review notifications, OTP, lead alerts)
* Hosting: Netlify or Vercel (make it work on both; include `netlify.toml`)
* Analytics: GA4 + Google Search Console verification meta tag + Microsoft Clarity (all optional by env)
* Testing: Vitest (unit), Playwright (E2E for the key flows)

Rendering rule: all content pages (destinations, places, things-to-do, guides) are statically generated with ISR (revalidate on publish). Content must be present in the HTML on first load. Never render it client-side only, because Google and AI crawlers must be able to read it.

## 3. Site structure & URLs (SEO-friendly, lowercase, hyphenated)

```
/                                         Home
/destinations                             All destinations (country → state → place)
/destinations/[country]/[region]          e.g. /destinations/india/andaman-and-nicobar
/destinations/[country]/[region]/[place]  e.g. /destinations/india/andaman-and-nicobar/havelock-island
/things-to-do/[place]                     e.g. /things-to-do/havelock-island
/things-to-do/[place]/[activity]          e.g. /things-to-do/havelock-island/scuba-diving
/attractions/[slug]                       Single attraction (beach, museum, viewpoint…)
/itinerary-builder                        The planner tool
/itineraries                              Ready-made sample itineraries
/itineraries/[slug]                       e.g. /itineraries/andaman-5-days-honeymoon
/trip/[shareId]                           Shared user-created itinerary (noindex)
/guides/[slug]                            Long-form guides (best time to visit, how to reach, budget…)
/stories                                  Traveller experiences (user-submitted)
/stories/[slug]
/reviews                                  All reviews hub
/search                                   AI search results page
/about, /team/[author], /contact, /how-we-review, /editorial-policy
/privacy-policy, /terms, /cancellation-refund-policy, /cookie-policy
/account (profile, my trips, my reviews), /admin (protected)
```

Add breadcrumbs on every page (visual + `BreadcrumbList` schema).

## 4. Destination / place page template (the core SEO page)

Every place page follows this exact block order. Each block is a reusable component fed from the database:

1. H1: "{{Place}} Travel Guide {{Year}}: Things to Do, Best Time & Tips"
2. Quick Answer box (AEO): a 40–60 word direct answer to "Is {{place}} worth visiting and what is it known for?"
3. Key Facts table: best time to visit, ideal duration, nearest airport/port, how to reach, budget range per day, language, network/ATM availability, permits needed. All values come from the DB; use `TODO-VERIFY` if unknown.
4. Top things to do: cards linked to activity/attraction pages (image, rating, duration, price range, "Add to itinerary" button)
5. Best time to visit: month-by-month table (weather, crowd level, sea conditions)
6. How to reach & get around: flight / ferry / road, with a "last verified on" date
7. Where to stay: area-wise (budget / mid / luxury). Affiliate-ready component.
8. Sample itineraries: 2, 3, 5 days, with a one-click "Customise this in the Itinerary Builder" button
9. Map: all attractions as pins
10. Traveller reviews & stories: aggregate rating, rating breakdown, latest verified reviews
11. FAQs: 8–12 real questions, each answered in 2–4 sentences (feeds `FAQPage` schema)
12. Author box: name, photo, credentials (e.g. "PADI Course Director, lives on Havelock"), "Last updated" date, "Fact-checked by"
13. Sources/References: official links (tourism department, ferry operator, etc.)
14. Related places + internal links: nearby places, related guides
15. Sticky CTA: "Plan my trip" (itinerary builder) + WhatsApp enquiry

Things-to-do and attraction pages use a lighter version of the same pattern: quick answer, key facts (timings, fee, duration, best time, how to reach, accessibility, suitable for), what to expect, tips, reviews, FAQs, map, nearby.

## 5. SEO requirements (technical)

* Unique `<title>` (≤60 chars) and meta description (≤155 chars) per page, generated from DB fields with manual override
* Canonical URL on every page; `noindex` on search results, shared trips, account and admin pages
* Open Graph + Twitter cards with auto-generated OG images (`next/og`): place name + hero image + brand
* Split XML sitemaps: `/sitemap.xml` index → destinations, things-to-do, attractions, guides, itineraries, stories. Use real `lastmod` from DB `updated_at`.
* `robots.txt` generated by the app
* JSON-LD structured data (one helper per type, validated with zod):
  * `Organization` + `WebSite` with `SearchAction` (sitelinks search box) on home
  * `TouristDestination` on place pages
  * `TouristAttraction` on attraction pages
  * `TouristTrip` + `ItemList` on itineraries
  * `FAQPage`, `BreadcrumbList`, `Article` (guides/stories) with `author` → `Person`
  * `Review` / `AggregateRating` only where Google's policies allow it. No self-serving ratings about our own organisation. Add a code comment explaining this.
* Core Web Vitals targets: LCP < 2.0s, CLS < 0.05, INP < 200ms. Lighthouse ≥ 95 in Performance, SEO, Accessibility and Best Practices on mobile.
* Proper heading hierarchy (one H1), descriptive alt text (required field in admin), lazy-load below-the-fold images, preload the hero image
* Automatic internal linking: a "Related" engine based on same region, shared tags and nearby coordinates
* 301 redirect manager in admin (old slug → new slug when a slug changes)
* Pagination with proper links; no infinite-scroll-only content
* Prepare for multi-language later (`hreflang` ready, `en-IN` default) but ship English only

## 6. AEO + GEO requirements (getting picked up by Google AI Overviews, ChatGPT, Perplexity, Gemini, Claude)

* Write H2/H3s as real questions travellers ask ("How do I reach Havelock from Port Blair?"), followed immediately by a direct 1–2 sentence answer, then details
* Use tables, numbered steps and bullet lists for facts (AI engines extract these well)
* Every factual block shows "Last verified: {{date}}". Store `verified_at` per fact block in the DB.
* Specific, citable facts with numbers and units (e.g. "ferry takes about 1.5–2.5 hours"), never vague claims
* Strong E-E-A-T: author pages with real credentials and photo, `/editorial-policy`, `/how-we-review`, original photos (flag stock images in admin)
* Consistent entity naming (e.g. always "Havelock Island (Swaraj Dweep)" on first mention) across pages and schema `sameAs`
* Generate `/llms.txt` (and `/llms-full.txt`) automatically, listing key pages with one-line summaries
* `robots.txt`: allow Googlebot and Bingbot, and make AI crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended) configurable from admin settings, default = allowed
* "Key takeaways" summary box at the top of long guides
* Original data blocks where possible (e.g. "Based on {{N}} verified traveller reviews, the best month rated is…"), computed from our own review data

## 7. AI Search (search bar in header + `/search` page)

Behaviour:

* One search box that understands natural language, e.g. "quiet beaches near Havelock good for snorkelling in December" or "3 day honeymoon plan Andaman under 40k"
* Hybrid retrieval: Postgres full-text (keyword) + pgvector (semantic) over places, attractions, activities, guides, itineraries and stories. Merge with Reciprocal Rank Fusion.
* Query understanding: the LLM turns the query into structured filters (`place`, `category`, `month`, `budget`, `duration`, `traveller_type`) returned as JSON validated by zod. Apply them as DB filters.
* AI answer card at the top: a short 2–4 sentence answer generated only from the retrieved results, with inline links to our pages as citations. If the results don't contain the answer, say so. Never make things up.
* Results grouped by type (Places / Things to do / Itineraries / Guides / Stories) with filters
* Autocomplete suggestions (instant, keyword-based, no AI call) + recent and popular searches
* "Turn this into an itinerary" button that sends the query to the Itinerary Builder

Cost & safety:

* Cache AI answers by normalised query (Postgres table or Upstash Redis) for 7 days
* Rate limit per IP and per user (e.g. 20 AI searches/hour for guests)
* Fallback to keyword-only search if the AI provider fails or times out (>4s)
* Log queries (anonymised) in a `search_logs` table. Show "top searches with zero results" in admin. This is the content-gap list.
* Embeddings regenerate automatically when content is published or updated (DB trigger → queue → edge function or route handler)

## 8. Itinerary Builder (`/itinerary-builder`), the main feature

Step 1: Trip inputs (simple multi-step form, mobile friendly): destination(s), start date or month, number of days, travellers (adults/children), traveller type (solo / couple / honeymoon / family / friends / group), budget level (budget / mid / luxury, or an amount in ₹), interests (beaches, scuba & snorkelling, adventure, history, nature, food, photography, relaxation), pace (relaxed / balanced / packed), and special needs (non-swimmer, elderly, kids, mobility).

Step 2: AI generation (grounded):

* The AI builds the day-by-day plan only from attractions/activities that exist in our database for those places. Pass it the candidate list (id, name, duration, best time of day, open days, area, coordinates, price range).
* Output must be strict JSON (validated by zod): days → time slots (morning/afternoon/evening) → item id, start time, duration, travel time from previous, notes, and inter-island transfers (e.g. ferry days)
* Respect constraints: opening days/hours, realistic travel times between points (from coordinates), no diving within 18–24 hours before a flight (add as a safety rule), sunrise/sunset spots at the right time, buffer time on ferry days
* Stream the result to the UI for a fast feel
* Manual mode without AI: user picks attractions and drags them into days

Step 3: Editing:

* Drag-and-drop reorder within and between days (dnd-kit)
* Add/remove items, swap with "similar alternatives", add free-text notes, add a day
* Live map showing each day's route with numbered pins
* Auto-recalculated estimated daily cost range and total travel time
* Warnings (e.g. "Day 3 is very packed", "This place is closed on Mondays")

Step 4: Save & share:

* Guests can build; login (email OTP or Google) required to save
* Save to "My Trips"; duplicate; rename
* Share link `/trip/[shareId]` (read-only, `noindex`); WhatsApp share button with pre-filled text; copy link
* Download PDF (clean branded layout) and add to Google Calendar (.ics)
* "Get this trip quoted": lead form pre-filled with the itinerary. Saved to a `leads` table, emails the admin, and opens WhatsApp with a summary.
* Later: "Book this trip" through the booking provider layer (Section 11)

## 9. Reviews & Traveller Experiences (trust system)

Reviews (on attractions, activities, places, and the company/services):

* Login required (email OTP / Google). One review per user per item, editable.
* Fields: overall stars (1–5), aspect ratings (value, experience, safety, staff/guide, cleanliness where relevant), title, text (min. 50 characters), month/year visited, traveller type, up to 6 photos (auto-compress, strip EXIF GPS data for privacy), optional "tips for others"
* Verified badge: "Verified traveller" if the review is linked to a real lead/booking in our system (admin can also mark it manually with a note). Unverified reviews are still shown, just without the badge.
* Moderation pipeline: on submit → AI pre-screen (spam, profanity, personal data, off-topic, promotional links) → status `pending` → admin approves or rejects with a reason → user gets an email. Auto-approve can be switched on per trust level later.
* Honesty rules (state these in `/how-we-review`): we never delete negative reviews for being negative, we don't pay for or incentivise reviews, and every rating is shown. No review gating.
* Owner/management public response to any review
* "Helpful" votes, sort (most recent / most helpful / highest / lowest), filter by traveller type and rating
* "Report review" button → admin queue
* Rating breakdown bar chart plus "X% of travellers recommend"
* Review photos feed into the attraction gallery (with credit)

Traveller Stories (`/stories`):

* Logged-in users submit a trip story: title, cover image, rich-text body (Tiptap editor), photos, places visited (linked to our place pages), trip dates, optionally their itinerary
* Same moderation pipeline; published stories get `Article` schema with the user as author
* Linked automatically on related place pages ("Real traveller stories from Havelock")
* Author profile showing their reviews and stories, and badges like "Top contributor"

Anti-abuse: rate limits, hCaptcha or Cloudflare Turnstile on submit, duplicate-text detection, and an admin flag for IP/user clusters.

## 10. Trust & compliance pages/features

* `/about` (real story, team photos, years of experience, location), `/team/[author]`, `/contact` (address, map, phone, WhatsApp, email, hours)
* Licences/registrations section (placeholders), plus partner and association logos (admin-managed)
* Privacy policy compliant with India's Digital Personal Data Protection Act 2023; also cover GDPR basics for international visitors
* Cookie consent banner (analytics only loads after consent), terms, cancellation & refund policy
* Data rights: user can download and delete their account data from `/account`
* Security: RLS on all tables, server-side validation, CSP headers, rate limiting, no secrets on the client, Supabase service key used only in server code
* Floating WhatsApp button (number from env/admin)

## 11. Admin panel (`/admin`, role-based: `admin`, `editor`, `moderator`)

* Content CRUD: countries, regions, places, attractions, activities, guides, sample itineraries, FAQs, authors
* Rich-text editor (Tiptap) with blocks: quick answer, key facts, table, FAQ, tip box, image gallery, map
* Per-page SEO panel: title, meta, slug, canonical, OG image, schema preview, noindex toggle, plus a live SERP preview and a checklist (word count, internal links, FAQ count, alt text, verified dates)
* Fact "last verified" dates with a "stale content" report (not verified in 6+ months)
* Moderation queues: reviews, stories, reports
* Leads inbox (status: new / contacted / quoted / won / lost; export CSV)
* Search insights (top queries, zero-result queries)
* Settings: WhatsApp number, AI crawler toggles, auto-approve rules, analytics IDs
* Redirect manager

Booking/affiliate provider layer (build the structure now, connect later): `/lib/providers/` with a common interface (`searchHotels`, `searchActivities`, `searchFlights`, `getPackage`, `createBooking`), a `mock` provider for now, and empty stubs for `tbo` and an affiliate deep-link provider. UI components (hotel cards, "check prices" buttons) read from this layer, so going live later is just config.

## 12. Build phases (do them in order, and stop for my approval after Phase 0)

* Phase 0: Plan. Folder structure, full DB schema (tables, relations, indexes, RLS policies), component list, env vars, risks. Wait for approval.
* Phase 1: Foundation. Next.js setup, Tailwind/shadcn, design system (colours, typography, spacing), layout (header with search, mega-menu, footer), Supabase connection, auth (email OTP + Google), migrations, seed script.
* Phase 2: Content pages. Destination/place/things-to-do/attraction/guide templates (Section 4), breadcrumbs, related-links engine, all JSON-LD, sitemaps, robots, llms.txt, OG images. Seed Andaman content with `TODO-VERIFY` placeholders.
* Phase 3: AI Search. Embeddings pipeline, hybrid search, query parsing, AI answer card, caching, rate limits, fallback, search logs.
* Phase 4: Itinerary Builder. Inputs, grounded AI generation, manual mode, drag-drop editor, map, save/share, PDF, .ics, lead form, WhatsApp.
* Phase 5: Reviews & Stories. Submission, photo upload, AI pre-screen, moderation, verified badge, responses, votes, reports, aggregate ratings.
* Phase 6: Admin panel. Everything in Section 11, plus the provider layer with the mock provider.
* Phase 7: Trust, legal, polish. Trust pages, consent, security headers, accessibility pass (WCAG 2.2 AA), 404/500 pages, loading and empty states.
* Phase 8: QA & deploy. Playwright E2E (search → build itinerary → save → share; submit review → moderate → visible), Lighthouse report, schema validation, broken-link check, deployment guide in `README.md` (Netlify + Vercel), and a post-launch checklist (Search Console, sitemap submit, GA4).

## 13. Environment variables (create `.env.example`)

```
NEXT_PUBLIC_SITE_URL=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=
AI_MODEL=
EMBEDDINGS_PROVIDER=
EMBEDDINGS_API_KEY=
RESEND_API_KEY=
ADMIN_NOTIFY_EMAIL=
NEXT_PUBLIC_WHATSAPP_NUMBER=
NEXT_PUBLIC_GA4_ID=
NEXT_PUBLIC_CLARITY_ID=
GOOGLE_SITE_VERIFICATION=
TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
NEXT_PUBLIC_MAPS_PROVIDER=osm
TBO_API_URL=
TBO_USERNAME=
TBO_PASSWORD=
```

## 14. Definition of done

* `npm run build`, `lint`, `typecheck` and all tests pass with zero errors
* Lighthouse mobile ≥ 95 on home, a place page and a things-to-do page
* All JSON-LD passes Google's Rich Results Test and the Schema.org validator (document how to check)
* Content is visible with JavaScript disabled on all public content pages
* RLS verified: a normal user cannot read or edit other users' private data or unpublished content
* AI features degrade gracefully when the AI key is missing or the provider is down
* `README.md` covers setup, seeding, deploying, adding a new destination, and moderating reviews
* `CONTENT_TODO.md` lists every `TODO-VERIFY` item that needs real data from me

Keep code clean, modular and commented where the logic is non-obvious. Ask me before adding any paid service not listed here.
