import Link from "next/link";
import { ArrowRight, Route, SearchX } from "lucide-react";
import { CardGrid, EntryCard } from "@/components/content/cards";
import { getContentIndex } from "@/lib/data/content-index";
import type { ContentIndex, IndexEntry } from "@/lib/data/index-types";
import { features } from "@/lib/env.server";
import { routes } from "@/lib/routes";
import { hasFilters, itineraryBuilderHref, parseSearchParams, searchHref, type SearchParamsRecord, type SearchState } from "@/lib/search/filters";
import { searchablePlaces } from "@/lib/search/places";
import { currentRequester } from "@/lib/search/requester";
import { runSearch, type SearchOutcome } from "@/lib/search/search";
import { popularSearches } from "@/lib/search/suggest";
import { MAX_SOURCES, isDefaultReading, signTicket } from "@/lib/search/ticket";
import { RESULT_GROUPS, groupOf, type GroupKey, type SearchHit } from "@/lib/search/types";
import { cn } from "@/lib/utils";
import { AnswerCard } from "./answer-card";
import { FilterChips, FilterForm } from "./filter-controls";
import { SearchBox } from "./search-box";

/** Per group in the "All" view; the group's tab shows the rest. */
const PER_GROUP = 6;
const MAX_IN_GROUP = 48;

function entryFor(index: ContentIndex, hit: SearchHit): IndexEntry | undefined {
  switch (hit.entityType) {
    case "destination":
      return index.destinations.find((d) => d.id === hit.entityId);
    case "poi":
      return index.pois.find((p) => p.id === hit.entityId);
    case "guide":
      return index.guides.find((g) => g.id === hit.entityId);
    case "itinerary_template":
      return index.itineraries.find((i) => i.id === hit.entityId);
    case "story":
      return undefined; // story pages arrive in Phase 5
  }
}

function Results({ hits, index }: { hits: SearchHit[]; index: ContentIndex }) {
  const placeNames = (ids: string[]) =>
    ids.map((id) => index.destinations.find((d) => d.id === id)?.name).filter((n): n is string => Boolean(n));
  return (
    <CardGrid>
      {hits.map((hit) => {
        const entry = entryFor(index, hit);
        return entry ? (
          <li key={hit.id}>
            <EntryCard entry={entry} placeNames={placeNames} />
          </li>
        ) : null;
      })}
    </CardGrid>
  );
}

function GroupTabs({ state, counts, total }: { state: SearchState; counts: SearchOutcome["counts"]; total: number }) {
  const tabs: Array<{ key: GroupKey | null; label: string; count: number }> = [
    { key: null, label: "All", count: total },
    ...RESULT_GROUPS.filter((g) => counts[g.key] > 0).map((g) => ({ key: g.key, label: g.label, count: counts[g.key] })),
  ];
  return (
    <nav aria-label="Result types" className="-mx-4 overflow-x-auto px-4">
      <ul className="flex gap-2 border-b">
        {tabs.map((tab) => {
          const current = tab.key === state.group;
          return (
            <li key={tab.key ?? "all"}>
              <Link
                href={searchHref({ ...state, group: tab.key })}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap",
                  current ? "border-lagoon text-lagoon-700" : "border-transparent text-muted-foreground hover:text-ink",
                )}
              >
                {tab.label}
                <span className="rounded-full bg-muted px-1.5 text-xs font-medium">{tab.count}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function NoResults({ q, popular, filtered }: { q: string; popular: string[]; filtered: boolean }) {
  return (
    <div className="rounded-xl border bg-white p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <SearchX className="size-5 text-muted-foreground" aria-hidden /> No pages match “{q}”
      </h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Check the spelling, or try fewer or different words.</li>
        {filtered && <li>Remove a filter.</li>}
        <li>
          Browse <Link href={routes.destinations} className="text-lagoon-700 hover:underline">destinations</Link>,{" "}
          <Link href={routes.itineraries} className="text-lagoon-700 hover:underline">itineraries</Link> or{" "}
          <Link href={routes.guides} className="text-lagoon-700 hover:underline">guides</Link>.
        </li>
      </ul>
      <PopularSearches popular={popular} />
    </div>
  );
}

export function PopularSearches({ popular, title = "Popular searches" }: { popular: string[]; title?: string }) {
  if (popular.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {popular.map((q) => (
          <li key={q}>
            <Link
              href={searchHref({ q })}
              className="inline-flex rounded-full border bg-white px-3 py-1 text-sm text-ink hover:border-lagoon"
            >
              {q}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The search box, pre-filled with the current query. */
export async function SearchHeader({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  const { q } = parseSearchParams(await searchParams);
  return (
    <SearchBox
      key={q}
      id="search-page-box"
      landmarkLabel="Search again"
      defaultValue={q}
      placeholder="Try “quiet beaches near Havelock for a family in December”"
      className="mt-4 max-w-3xl [&_input]:h-12 [&_input]:text-base"
    />
  );
}

/** Everything below the search box: request-time, so it streams in under <Suspense>. */
export async function SearchResults({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  const state = parseSearchParams(await searchParams);
  const [index, popular] = await Promise.all([getContentIndex(), popularSearches()]);

  if (!state.q.trim()) {
    return (
      <div>
        <p className="text-muted-foreground">
          Ask in your own words: a place, an activity, a month, a budget or who you&apos;re travelling with.
        </p>
        <PopularSearches popular={popular} title="Try one of these" />
      </div>
    );
  }

  const who = await currentRequester();
  const outcome = await runSearch(state, who);
  const placeName = (slug: string) => searchablePlaces(index).find((p) => p.slug === slug)?.name;
  const visible = outcome.hits.filter((h) => entryFor(index, h));
  const total = visible.length;
  const counts = { ...outcome.counts };
  for (const g of RESULT_GROUPS) counts[g.key] = visible.filter((h) => groupOf(h.entityType) === g.key).length;

  const ticket =
    features.ai && total > 0 && state.group === null
      ? signTicket({
          q: outcome.normalized,
          ids: visible.slice(0, MAX_SOURCES).map((h) => h.id),
          cacheable: isDefaultReading(state),
        })
      : null;

  // "All" view: groups ordered by their best result, so the most relevant kind comes first.
  const groups = RESULT_GROUPS.map((g) => ({
    ...g,
    hits: visible.filter((h) => groupOf(h.entityType) === g.key),
  }))
    .filter((g) => g.hits.length > 0)
    .sort((a, b) => visible.indexOf(a.hits[0]!) - visible.indexOf(b.hits[0]!));

  return (
    <div className="space-y-6">
      <h2 className="sr-only">Results for “{state.q}”</h2>
      <FilterChips state={state} aiFilters={outcome.aiFilters} relaxed={outcome.relaxed} placeName={placeName} />
      <FilterForm state={state} applied={outcome.applied} places={searchablePlaces(index)} />

      {outcome.failed ? (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          Search isn&apos;t working right now. Please try again in a minute.
        </p>
      ) : total === 0 ? (
        <NoResults q={state.q} popular={popular} filtered={hasFilters(outcome.applied)} />
      ) : (
        <>
          {ticket && <AnswerCard key={ticket} ticket={ticket} />}

          <GroupTabs state={state} counts={counts} total={total} />

          {state.group === null ? (
            groups.map((g) => (
              <section key={g.key} aria-labelledby={`results-${g.key}`}>
                <div className="flex items-baseline justify-between gap-4">
                  <h2 id={`results-${g.key}`} className="text-xl font-bold">
                    {g.label}
                  </h2>
                  {g.hits.length > PER_GROUP && (
                    <Link
                      href={searchHref({ ...state, group: g.key })}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-lagoon-700 hover:underline"
                    >
                      All {g.hits.length} <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  )}
                </div>
                <div className="mt-3">
                  <Results hits={g.hits.slice(0, PER_GROUP)} index={index} />
                </div>
              </section>
            ))
          ) : (
            <section aria-label={RESULT_GROUPS.find((g) => g.key === state.group)!.label}>
              <Results
                hits={visible.filter((h) => groupOf(h.entityType) === state.group).slice(0, MAX_IN_GROUP)}
                index={index}
              />
            </section>
          )}
        </>
      )}

      <div className="flex flex-col items-start gap-3 rounded-xl border bg-sand/40 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-ink">Planning a trip around this?</p>
          <p className="text-sm text-muted-foreground">Start a day-by-day plan from your search. You can change everything.</p>
        </div>
        <Link
          href={itineraryBuilderHref(routes.itineraryBuilder, state.q, outcome.applied)}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/85"
        >
          <Route className="size-4" aria-hidden /> Turn this into an itinerary
        </Link>
      </div>
    </div>
  );
}
