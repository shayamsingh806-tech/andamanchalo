import "server-only";

import { runAfter } from "@/lib/after";
import { getAiProvider } from "@/lib/ai/provider";
import { getContentIndex } from "@/lib/data/content-index";
import { getEmbeddingsProvider } from "@/lib/embeddings/provider";
import { readCachedFilters, writeCachedFilters } from "./cache";
import { mergeFilters, type SearchState } from "./filters";
import { logSearch } from "./log";
import { normalizeQuery } from "./normalize";
import { placeBySlug, placeOptions } from "./places";
import { takeAiQuota } from "./quota";
import type { Requester } from "./requester";
import { retrieve } from "./retrieve";
import { embedQuery, parseQuery } from "./understand";
import {
  FILTER_KEYS,
  RESULT_GROUPS,
  groupOf,
  type AiSearchStatus,
  type FilterKey,
  type GroupKey,
  type SearchFilters,
  type SearchHit,
} from "./types";

export interface SearchOutcome {
  normalized: string;
  /** Every result across groups, best first. */
  hits: SearchHit[];
  counts: Record<GroupKey, number>;
  /** The filters the results were retrieved with. */
  applied: SearchFilters;
  /** What the model read from the query (before the visitor removed any). */
  aiFilters: SearchFilters;
  /** The AI's filters matched nothing, so the results ignore them. */
  relaxed: boolean;
  aiStatus: AiSearchStatus;
  /** Vector (meaning-based) retrieval was part of this search. */
  semantic: boolean;
  /** Retrieval failed: show an error, not "no results". */
  failed: boolean;
}

const emptyCounts = (): Record<GroupKey, number> =>
  Object.fromEntries(RESULT_GROUPS.map((g) => [g.key, 0])) as Record<GroupKey, number>;

/** Drop a place slug that isn't a searchable place (renamed, unpublished, or made up). */
function withKnownPlace(filters: SearchFilters, known: (slug: string) => boolean): SearchFilters {
  if (!filters.place || known(filters.place)) return filters;
  const rest = { ...filters };
  delete rest.place;
  return rest;
}

/**
 * One search, end to end:
 *
 *   normalise -> [cached filters?] -> quota -> parse + embed (parallel, 4 s cap)
 *   -> merge filters (the visitor's beat the AI's) -> hybrid retrieval + RRF
 *   -> zero results with AI filters? retry without them -> log
 *
 * Every AI step is optional: no key, a timeout, an error or a used-up quota
 * all end in the same place, keyword search with the visitor's own filters.
 */
export async function runSearch(state: SearchState, who: Requester): Promise<SearchOutcome> {
  const started = performance.now();
  const normalized = normalizeQuery(state.q);
  const outcome: SearchOutcome = {
    normalized,
    hits: [],
    counts: emptyCounts(),
    applied: {},
    aiFilters: {},
    relaxed: false,
    aiStatus: "disabled",
    semantic: false,
    failed: false,
  };
  if (!normalized) return outcome;

  const index = await getContentIndex();
  const known = (slug: string) => placeBySlug(index, slug) !== null;
  const ai = state.ai ? getAiProvider() : null;
  const embeddings = getEmbeddingsProvider();

  let aiFilters: SearchFilters = {};
  let embedding: number[] | null = null;
  const cachedFilters = ai ? await readCachedFilters(normalized) : null;
  if (cachedFilters) {
    aiFilters = cachedFilters;
    outcome.aiStatus = "cached";
  }

  const wantParse = ai !== null && cachedFilters === null;
  if (wantParse || embeddings) {
    if (await takeAiQuota("search", who)) {
      const [parsed, vector] = await Promise.all([
        wantParse && ai ? parseQuery(ai, normalized, placeOptions(index), who) : null,
        embeddings ? embedQuery(embeddings, normalized) : null,
      ]);
      if (parsed) {
        outcome.aiStatus = parsed.status;
        aiFilters = parsed.filters;
        if (parsed.status === "ok") runAfter(() => writeCachedFilters(normalized, parsed.filters));
      }
      embedding = vector;
    } else if (wantParse) {
      outcome.aiStatus = "rate_limited";
    }
  }

  outcome.aiFilters = withKnownPlace(aiFilters, known);
  const explicit = withKnownPlace(state.explicit, known);
  const search = (filters: SearchFilters) =>
    retrieve({ query: normalized, filters, placeId: placeBySlug(index, filters.place)?.id ?? null, embedding });

  outcome.applied = mergeFilters(explicit, outcome.aiFilters, state.drop);
  let result = await search(outcome.applied);

  // The model's reading can be stricter than our content ("beach for
  // honeymoon in May under 10k"). Rather than an empty page, show results
  // without the AI's filters and say so.
  const fromAi: FilterKey[] = FILTER_KEYS.filter(
    (key) => explicit[key] === undefined && outcome.applied[key] !== undefined,
  );
  if (result.ok && result.hits.length === 0 && fromAi.length > 0) {
    outcome.applied = mergeFilters(explicit, {}, []);
    outcome.relaxed = true;
    result = await search(outcome.applied);
  }

  if (result.ok) {
    outcome.hits = result.hits;
    outcome.semantic = result.semantic;
    for (const hit of result.hits) outcome.counts[groupOf(hit.entityType)]++;
  } else {
    console.error(`search failed: ${result.error}`);
    outcome.failed = true;
  }

  if (!outcome.failed) {
    logSearch({
      normalized,
      filters: outcome.applied,
      resultCount: outcome.hits.length,
      aiStatus: outcome.aiStatus,
      latencyMs: performance.now() - started,
      sessionHash: who.sessionHash,
    });
  }
  return outcome;
}
