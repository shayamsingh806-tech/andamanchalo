import Link from "next/link";
import { ArrowRightIcon, CalendarDaysIcon, MapPinnedIcon, MessageSquareQuoteIcon } from "lucide-react";
import { HeaderSearch } from "@/components/layout/header-search";
import { routes } from "@/lib/routes";
import { andamanPlaces, site } from "@/lib/site";

/*
 * Phase 1 home: brand, search and entry points only. Destination content,
 * featured itineraries and reviews arrive in Phase 2+. No numbers or claims
 * that are not backed by data appear here.
 */
export default function HomePage() {
  return (
    <>
      <section className="relative overflow-hidden bg-gradient-to-b from-lagoon-50 to-white">
        <div className="container-page py-16 sm:py-24">
          <p className="mb-3 text-sm font-semibold tracking-wide text-lagoon-700 uppercase">Andaman Islands trip planner</p>
          <h1 className="max-w-3xl text-4xl font-extrabold sm:text-5xl">{site.tagline}</h1>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">{site.description}</p>
          <div className="mt-8 flex max-w-2xl flex-col gap-3 sm:flex-row">
            <HeaderSearch id="home-search" className="flex-1 [&_input]:h-12 [&_input]:text-base" />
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
      </section>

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
            },
            {
              icon: MapPinnedIcon,
              title: "Practical guides",
              body: "Islands, beaches and activities explained, with every fact checked and dated by our editors.",
              href: routes.guides,
            },
            {
              icon: MessageSquareQuoteIcon,
              title: "Reviews from real travellers",
              body: "Every review is moderated before it appears, and verified trips are clearly labelled.",
              href: routes.reviews,
            },
          ].map((item) => (
            <li key={item.title} className="rounded-xl border bg-sand/50 p-6">
              <item.icon className="size-6 text-coral" aria-hidden="true" />
              <h3 className="mt-3 text-lg font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{item.body}</p>
              <Link href={item.href} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-lagoon-700 hover:underline">
                Learn more <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
