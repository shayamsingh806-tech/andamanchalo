import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { getContentIndex } from "@/lib/data/content-index";
import type { ContentIndex } from "@/lib/data/index-types";
import { CONTENT_TAG } from "@/lib/data/tags";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getStaticSupabase } from "@/lib/supabase/static";
import { normalizeQuery } from "./normalize";
import { searchablePlaces } from "./places";
import type { SearchEntity } from "./types";

export interface Suggestion {
  title: string;
  url: string;
  type: SearchEntity;
  kind: string | null;
}

/** Instant autocomplete: title prefixes, words and alternate names. Keyword-only, no AI. */
export async function suggest(raw: string, limit = 8): Promise<Suggestion[]> {
  const q = normalizeQuery(raw);
  const supabase = getStaticSupabase();
  if (!supabase || q.length < 2) return [];
  const { data, error } = await supabase.rpc("search_suggest", { p_query: q, p_limit: limit });
  if (error) {
    console.error(`search_suggest: ${error.message}`);
    return [];
  }
  return (data ?? []).map((row) => ({
    title: row.title,
    url: row.url,
    type: row.entity_type,
    kind: (row.kind as string | null) ?? null,
  }));
}

/**
 * Starter searches built from our own content, so each one has results:
 * things to do in the first few places, plus a few activities we cover.
 * Shown until there are enough real searches to rank.
 */
export function starterSearches(index: ContentIndex, limit = 6): string[] {
  const places = searchablePlaces(index)
    .filter((p) => index.pois.some((poi) => poi.destinationId === p.id && !poi.noindex))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, 3)
    .map((p) => `things to do in ${p.name.toLowerCase()}`);
  const has = (category: string) => index.pois.some((poi) => poi.category === category && !poi.noindex);
  const activities = [
    has("beach") && "best beaches",
    has("dive") && "scuba diving",
    has("snorkel") && "snorkelling",
    index.itineraries.length > 0 && "itinerary",
  ].filter((s): s is string => Boolean(s));
  return [...places, ...activities].slice(0, limit);
}

/** Only plain queries make the public list: no symbols, codes or scrubbed placeholders. */
const PLAIN_QUERY = /^[a-z][a-z0-9 ,'-]{2,59}$/;

/**
 * What visitors search for most (last 30 days, at least 5 different
 * visitors, only queries that found results), padded with starter searches.
 * Recomputed at most hourly.
 */
export async function popularSearches(limit = 6): Promise<string[]> {
  "use cache";
  cacheTag(CONTENT_TAG);
  cacheLife("hours");
  const index = await getContentIndex();
  const starters = starterSearches(index, limit);
  const admin = getAdminSupabase();
  if (!admin) return starters;
  const { data, error } = await admin.rpc("popular_searches", { p_days: 30, p_limit: limit, p_min_sessions: 5 });
  if (error) {
    console.error(`popular_searches: ${error.message}`);
    return starters;
  }
  const popular = (data ?? []).map((row) => row.query).filter((q) => PLAIN_QUERY.test(q));
  return [...new Set([...popular, ...starters])].slice(0, limit);
}
