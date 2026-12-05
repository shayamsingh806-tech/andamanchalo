import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ItineraryBuilder } from "@/components/itinerary/itinerary-builder";
import { features } from "@/lib/env.server";
import { getPlannerCatalog } from "@/lib/itinerary/catalog.server";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";

/*
 * /itinerary-builder. The heading, introduction and sample itineraries are
 * static HTML (crawlable); the builder itself renders only in the browser,
 * where the visitor's draft lives. The planning catalog is cached with the
 * rest of the published content.
 */

export const ensureStatic = "navigation";

export const metadata: Metadata = pageMetadata({
  title: "Andaman Itinerary Builder: Plan Your Trip Day by Day",
  description:
    "Build a day-by-day Andaman itinerary with ferries between islands, sunrise and sunset spots and checks for opening days. Save, share or get it quoted.",
  path: routes.itineraryBuilder,
});

function BuilderFallback() {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border bg-sand/60 p-5 sm:p-8" role="status">
      <span className="sr-only">Loading the trip planner…</span>
      <div className="h-4 w-24 rounded bg-muted" />
      <div className="mt-4 h-1.5 rounded-full bg-white" />
      <div className="mt-6 h-7 w-2/3 rounded bg-muted" />
      <div className="mt-6 flex flex-wrap gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-9 w-32 rounded-full bg-white" />
        ))}
      </div>
      <noscript>
        <p className="mt-6 text-sm">The itinerary builder needs JavaScript. You can still browse our sample itineraries below.</p>
      </noscript>
    </div>
  );
}

export default async function ItineraryBuilderPage() {
  const catalog = await getPlannerCatalog();
  const templates = [...catalog.templates].sort((a, b) => a.days - b.days);

  return (
    <div className="pb-16">
      <div className="bg-gradient-to-b from-lagoon-50 to-white">
        <div className="container-page pt-8 pb-6">
          <h1 className="text-3xl font-extrabold sm:text-4xl">Itinerary builder</h1>
          <p className="mt-2 max-w-2xl text-ink/80">
            Tell us where and when you&apos;re going and what you enjoy. We&apos;ll draft a day-by-day plan from the places and
            ferry routes in our guide, check it for closed days, busy ferry days and diving before your flight, and you can
            drag things around until it&apos;s right. Save it, share it, or ask us to quote it.
          </p>
        </div>
      </div>

      <div className="container-page mt-6">
        <Suspense fallback={<BuilderFallback />}>
          <ItineraryBuilder catalog={catalog} aiEnabled={features.ai} />
        </Suspense>
      </div>

      <div className="container-page mt-12 grid gap-8 md:grid-cols-2">
        <section aria-labelledby="how-title">
          <h2 id="how-title" className="text-xl font-bold">
            How it works
          </h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-ink/90">
            <li>Pick your islands, dates, group and interests.</li>
            <li>We build a plan using only places and routes from our guide, keeping ferry days light.</li>
            <li>Drag stops between days, swap them for similar ones, and add your own notes.</li>
            <li>Save it to your account, share a link, download a PDF or add it to your calendar.</li>
          </ol>
          <p className="mt-3 text-sm text-muted-foreground">
            Times and durations are planning estimates. Check opening hours, permits and ferry timings with official sources
            before you travel.
          </p>
        </section>
        {templates.length > 0 ? (
          <section aria-labelledby="samples-title">
            <h2 id="samples-title" className="text-xl font-bold">
              Start from a sample itinerary
            </h2>
            <ul className="mt-3 space-y-2">
              {templates.map((t) => (
                <li key={t.slug}>
                  <Link href={routes.itinerary(t.slug)} className="font-medium text-lagoon-700 hover:underline">
                    {t.title}
                  </Link>{" "}
                  <span className="text-sm text-muted-foreground">
                    ({t.days} day{t.days === 1 ? "" : "s"}) ·{" "}
                    <Link href={`${routes.itineraryBuilder}?template=${t.slug}`} className="hover:underline">
                      open in the builder
                    </Link>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
