import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchHeader, SearchResults } from "@/components/search/search-results";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";

/*
 * /search: one natural-language box, hybrid results grouped by type and an
 * AI answer card grounded in those results. Not indexed (spec §7). The
 * heading and frame are the static shell; the box and results depend on
 * the query and stream in under <Suspense>.
 */

export const ensureStatic = "shell";

export const metadata: Metadata = pageMetadata({
  title: "Search",
  description: "Search Andaman places, things to do, itineraries and guides in your own words.",
  path: routes.search,
  noindex: true,
});

function BoxFallback() {
  return <div className="mt-4 h-12 max-w-3xl rounded-full border bg-white" aria-hidden />;
}

function ResultsFallback() {
  return (
    <div className="space-y-4" role="status">
      <span className="sr-only">Loading results…</span>
      <div className="h-10 rounded-xl bg-muted/60" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-56 animate-pulse rounded-xl bg-muted/60" />
        ))}
      </div>
    </div>
  );
}

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <div className="pb-16">
      <div className="bg-gradient-to-b from-lagoon-50 to-white">
        <div className="container-page pt-8 pb-6">
          <h1 className="text-3xl font-extrabold sm:text-4xl">Search</h1>
          <Suspense fallback={<BoxFallback />}>
            <SearchHeader searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
      <div className="container-page mt-4">
        <Suspense fallback={<ResultsFallback />}>
          <SearchResults searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
