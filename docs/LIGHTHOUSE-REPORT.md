# Lighthouse report

**Spec target (§5, §14):** Lighthouse mobile ≥ 95 in Performance, Accessibility, Best Practices and SEO on the home page, a place page and a things-to-do page.
**Result:** met. Every audited page scores 100 in all four categories, on mobile and on desktop.

## How this was measured

- **Date:** 2026-12-05, at the end of Phase 8.
- **Tool:** `npm run lighthouse -- --base http://localhost:3500 --runs 3 --desktop` ([scripts/lighthouse.mts](../scripts/lighthouse.mts)). Lighthouse 13.7.0 in headless Google Chrome 158. Each page ran 3 times and the run with the median performance score was kept.
- **Mobile** uses Lighthouse's default mobile preset: a simulated mid-range phone on slow 4G with 4× CPU slowdown. **Desktop** uses its desktop preset.
- **Build:** a local production-mode build (`SITE_ENV=production`), so pages are indexable and SEO is scored as it will be live. It used mock AI and embeddings, no analytics IDs, and `ALLOW_LAUNCH_PLACEHOLDERS=1` so the launch gate let it build with the remaining `TODO-VERIFY` items. Content came from the hosted Supabase dev project. See README → [Lighthouse](../README.md#lighthouse) for the commands.
- **Server:** `next start` on a laptop, not the live CDN, so these are lab numbers and the live site will score differently. After launch, re-run against the live domain and watch the field data (Core Web Vitals) in Search Console.
- **Pages:** the first page of each kind in the sitemaps. \* marks the three the spec names.

## Scores

| Page | Device | Perf | A11y | Best pr. | SEO | LCP | CLS | TBT | Path |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Home * | mobile | 100 | 100 | 100 | 100 | 1.2 s | 0.000 | 52 ms | `/` |
| Place * | mobile | 100 | 100 | 100 | 100 | 1.2 s | 0.000 | 46 ms | `/destinations/india/andaman-and-nicobar-islands/port-blair` |
| Things to do * | mobile | 100 | 100 | 100 | 100 | 1.2 s | 0.000 | 39 ms | `/things-to-do/port-blair` |
| Attraction | mobile | 100 | 100 | 100 | 100 | 1.2 s | 0.000 | 50 ms | `/attractions/baratang-limestone-caves` |
| Itinerary | mobile | 100 | 100 | 100 | 100 | 1.2 s | 0.000 | 47 ms | `/itineraries/2-days-in-port-blair` |
| Guide | mobile | 100 | 100 | 100 | 100 | 1.2 s | 0.000 | 39 ms | `/guides/andaman-permits` |
| Home * | desktop | 100 | 100 | 100 | 100 | 0.3 s | 0.000 | 0 ms | `/` |
| Place * | desktop | 100 | 100 | 100 | 100 | 0.3 s | 0.000 | 0 ms | `/destinations/india/andaman-and-nicobar-islands/port-blair` |
| Things to do * | desktop | 100 | 100 | 100 | 100 | 0.3 s | 0.000 | 0 ms | `/things-to-do/port-blair` |
| Attraction | desktop | 100 | 100 | 100 | 100 | 0.3 s | 0.000 | 0 ms | `/attractions/baratang-limestone-caves` |
| Itinerary | desktop | 100 | 100 | 100 | 100 | 0.3 s | 0.000 | 0 ms | `/itineraries/2-days-in-port-blair` |
| Guide | desktop | 100 | 100 | 100 | 100 | 0.3 s | 0.000 | 0 ms | `/guides/andaman-permits` |

LCP = Largest Contentful Paint, CLS = Cumulative Layout Shift, TBT = Total Blocking Time (Lighthouse's lab stand-in for INP).

## Fixed during Phase 8

- **Best Practices 96 → 100 on every page.** Zod 4 probes for `new Function()` support, and our Content-Security-Policy (no `'unsafe-eval'`) blocks it. Chrome logged that as a CSP issue on every page. [instrumentation-client.ts](../instrumentation-client.ts) now turns on zod's `jitless` mode before the app starts, so it never probes. The `page-health` E2E test fails if a CSP issue comes back.
- **Home SEO 92 → 100.** The three "How Andaman Chalo helps" cards linked with "Learn more". They now say where they go ("Build an itinerary", "Browse the guides", "Read reviews").

## What still costs points

- **First Contentful Paint on mobile** is 1.2 s under the simulated slow 4G, just short of a perfect audit score. It doesn't move the rounded Performance score off 100.

## Re-running

Run it again after design changes, new third-party scripts or a Next.js upgrade, and against the live domain after launch. Replace the table above with the new `reports/lighthouse/latest.md`, and note what changed.
