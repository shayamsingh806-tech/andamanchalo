import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, CalendarDaysIcon, MapPinnedIcon, MessageSquareQuoteIcon } from "lucide-react";
import { CardGrid, GuideCard, ItineraryCard, PlaceCard, PoiCard } from "@/components/content/cards";
import { SearchBox } from "@/components/search/search-box";
import { JsonLd } from "@/components/seo/json-ld";
import { getContentIndex } from "@/lib/data/content-index";
import type { IndexPoi } from "@/lib/data/index-types";
import { placeNamer } from "@/lib/data/lookup";
import { routes } from "@/lib/routes";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/lib/seo/metadata";
import { andamanPlaces, site } from "@/lib/site";

/*
 * Home: search and entry points, then published places, attractions,
 * itineraries and guides from the content index. No numbers or claims that
 * are not backed by data appear here. Organization and WebSite structured
 * data live here only (never ratings about ourselves).
 */

export const ensureStatic = "navigation";

// Same title as the root layout default; pageMetadata adds the canonical URL and Open Graph fields.
export const metadata: Metadata = pageMetadata({
  title: site.name,
  seoTitle: `${site.name}: plan smarter Andaman trips`,
  description: site.description,
  path: routes.home,
});

/** Most-reviewed first, then by name (no editorial "top" claims). */
const byReviews = (a: IndexPoi, b: IndexPoi) =>
  (b.rating?.count ?? 0) - (a.rating?.count ?? 0) || a.label.localeCompare(b.label);

function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-sm font-semibold text-lagoon-700 hover:underline">
      {children} <ArrowRightIcon className="size-3.5" aria-hidden="true" />
    </Link>
  );
}

export default async function HomePage() {
  const index = await getContentIndex();
  const places = index.destinations.filter((d) => d.kind === "place").sort((a, b) => a.sortOrder - b.sortOrder);
  const placesWithPois = places.filter((d) => index.pois.some((p) => p.destinationId === d.id));
  const attractions = index.pois.filter((p) => p.kind === "attraction").sort(byReviews).slice(0, 6);
  const itineraries = [...index.itineraries].sort((a, b) => a.days - b.days).slice(0, 3);
  const guides = index.guides.slice(0, 4);
  const placeNames = placeNamer(index);

  return (
    <>
      <section className="relative overflow-hidden bg-gradient-to-b from-lagoon-50 to-white">
        <div className="container-page py-16 sm:py-24">
          <p className="mb-3 text-sm font-semibold tracking-wide text-lagoon-700 uppercase">Andaman Islands trip planner</p>
          <h1 className="max-w-3xl text-4xl font-extrabold sm:text-5xl">{site.tagline}</h1>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">{site.description}</p>
          <div className="mt-8 flex max-w-2xl flex-col gap-3 sm:flex-row">
            <SearchBox id="home-search" landmarkLabel="Search the guide" className="flex-1 [&_input]:h-12 [&_input]:text-base" />
            <Link
              href={routes.itineraryBuilder}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 font-semibold text-primary-foreground hover:bg-lagoon-700"
            >
              Plan my trip <ArrowRightIcon className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="places-heading" className="container-page py-12">
        <h2 id="places-heading" className="text-2xl font-bold">
          Explore the islands
        </h2>
        {places.length > 0 ? (
          <div className="mt-6">
            <CardGrid columns={3}>
              {places.map((p) => (
                <li key={p.id}>
                  <PlaceCard place={p} />
                </li>
              ))}
            </CardGrid>
          </div>
        ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {andamanPlaces.map((place) => (
            <li key={place.href}>
              <Link
                href={place.href}
                className="flex h-full min-h-24 flex-col justify-between rounded-xl border bg-white p-4 transition-colors hover:border-lagoon hover:bg-lagoon-50"
              >
                <MapPinnedIcon className="size-5 text-lagoon" aria-hidden="true" />
                <span className="mt-3 font-heading font-semibold text-ink">{place.label}</span>
              </Link>
            </li>
          ))}
        </ul>
        )}
      </section>

      {attractions.length > 0 && (
        <section aria-labelledby="attractions-heading" className="container-page py-12">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="attractions-heading" className="text-2xl font-bold">
              Beaches, sights and things to do
            </h2>
          </div>
          {/* The cards span every island, so link each island's list rather than one. */}
          {placesWithPois.length > 0 && (
            <nav aria-label="Things to do by island" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span className="text-muted-foreground">Things to do in:</span>
              {placesWithPois.map((d) => (
                <Link key={d.id} href={routes.thingsToDo(d.slug)} className="font-semibold text-lagoon-700 hover:underline">
                  {d.name}
                </Link>
              ))}
            </nav>
          )}
          <div className="mt-6">
            <CardGrid>
              {attractions.map((p) => (
                <li key={p.id}>
                  <PoiCard poi={p} />
                </li>
              ))}
            </CardGrid>
          </div>
        </section>
      )}

      {itineraries.length > 0 && (
        <section aria-labelledby="itineraries-heading" className="container-page py-12">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="itineraries-heading" className="text-2xl font-bold">
              Sample itineraries
            </h2>
            <MoreLink href={routes.itineraries}>All itineraries</MoreLink>
          </div>
          <div className="mt-6">
            <CardGrid>
              {itineraries.map((it) => (
                <li key={it.id}>
                  <ItineraryCard itinerary={it} placeNames={placeNames(it.placeIds)} />
                </li>
              ))}
            </CardGrid>
          </div>
        </section>
      )}

      {guides.length > 0 && (
        <section aria-labelledby="guides-heading" className="container-page py-12">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="guides-heading" className="text-2xl font-bold">
              Plan your trip
            </h2>
            <MoreLink href={routes.guides}>All guides</MoreLink>
          </div>
          <div className="mt-6">
            <CardGrid columns={4}>
              {guides.map((g) => (
                <li key={g.id}>
                  <GuideCard guide={g} />
                </li>
              ))}
            </CardGrid>
          </div>
        </section>
      )}

      <section aria-labelledby="how-heading" className="container-page py-12">
        <h2 id="how-heading" className="text-2xl font-bold">
          How {site.name} helps
        </h2>
        <ul className="mt-6 grid gap-6 md:grid-cols-3">
          {[
            {
              icon: CalendarDaysIcon,
              title: "Day-by-day itineraries",
              body: "Tell us your dates, pace and interests and get a realistic plan with ferry buffers built in.",
              href: routes.itineraryBuilder,
              cta: "Build an itinerary",
            },
            {
              icon: MapPinnedIcon,
              title: "Practical guides",
              body: "Islands, beaches and activities explained, with every fact checked and dated by our editors.",
              href: routes.guides,
              cta: "Browse the guides",
            },
            {
              icon: MessageSquareQuoteIcon,
              title: "Reviews from real travellers",
              body: "Every review is moderated before it appears, and verified trips are clearly labelled.",
              href: routes.reviews,
              cta: "Read reviews",
            },
          ].map((item) => (
            <li key={item.title} className="rounded-xl border bg-sand/50 p-6">
              <item.icon className="size-6 text-coral" aria-hidden="true" />
              <h3 className="mt-3 text-lg font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{item.body}</p>
              <Link href={item.href} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-lagoon-700 hover:underline">
                {item.cta} <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <JsonLd data={[organizationJsonLd(), websiteJsonLd()]} />
    </>
  );
}
