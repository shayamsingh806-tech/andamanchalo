/**
 * Shared search types. Kept free of server imports so client components
 * (the search box, the answer card) can use them too.
 */
import type { Enums } from "@/lib/supabase/database.types";

export type SearchEntity = Enums<"search_entity">;
export type PoiCategory = Enums<"poi_category">;
export type TravellerType = Enums<"traveller_type">;

export const POI_CATEGORIES = [
  "beach", "museum", "historical_site", "viewpoint", "island", "nature", "wildlife", "cave",
  "waterfall", "park", "market", "water_sport", "dive", "snorkel", "trek", "cruise", "show", "other",
] as const satisfies readonly PoiCategory[];

export const TRAVELLER_TYPES = [
  "solo", "couple", "honeymoon", "family", "friends", "group",
] as const satisfies readonly TravellerType[];

/** Result groups on /search, in page order (spec: Places / Things to do / Itineraries / Guides / Stories). */
export const RESULT_GROUPS = [
  { key: "places", label: "Places", entity: "destination" },
  { key: "things-to-do", label: "Things to do", entity: "poi" },
  { key: "itineraries", label: "Itineraries", entity: "itinerary_template" },
  { key: "guides", label: "Guides", entity: "guide" },
  { key: "stories", label: "Stories", entity: "story" },
] as const satisfies ReadonlyArray<{ key: string; label: string; entity: SearchEntity }>;

export type GroupKey = (typeof RESULT_GROUPS)[number]["key"];

export const groupOf = (entity: SearchEntity): GroupKey => RESULT_GROUPS.find((g) => g.entity === entity)!.key;

/**
 * Structured filters, from the URL (the visitor's choice) or from the model's
 * reading of the query. Every key is optional; absent means "any".
 */
export interface SearchFilters {
  /** Place slug, e.g. "havelock-island". */
  place?: string;
  /** Attraction/activity category (only narrows things to do). */
  category?: PoiCategory;
  /** 1-12. */
  month?: number;
  /** Upper budget in rupees. */
  budgetMaxInr?: number;
  /** Trip length in days (itineraries no longer than this). */
  durationDays?: number;
  travellerType?: TravellerType;
}

export type FilterKey = keyof SearchFilters;

export const FILTER_KEYS = [
  "place", "category", "month", "budgetMaxInr", "durationDays", "travellerType",
] as const satisfies readonly FilterKey[];

/** One fused search result. */
export interface SearchHit {
  id: string;
  entityType: SearchEntity;
  entityId: string;
  url: string;
  title: string;
  summary: string | null;
  /** "place", "attraction", "activity", a guide category... */
  kind: string | null;
  category: string | null;
  placeIds: string[];
  imageUrl: string | null;
  ratingAvg: number | null;
  durationDays: number | null;
  durationMinutes: number | null;
  budgetMinInr: number | null;
  budgetMaxInr: number | null;
  /** Reciprocal Rank Fusion score; higher is better. */
  score: number;
  /** Which retrieval lists found it. */
  matchedBy: Array<"keyword" | "fuzzy" | "semantic">;
}

/**
 * How the AI part of a search went. Matches search_logs.ai_status:
 * ok, cached (filters from the 7-day cache), timeout (> AI_TIMEOUT_MS),
 * error, rate_limited (hourly quota used up), disabled (no AI key or the
 * visitor turned AI filters off).
 */
export type AiSearchStatus = "ok" | "cached" | "timeout" | "error" | "rate_limited" | "disabled";

/** Events streamed (as NDJSON lines) by POST /api/search/answer. */
export type AnswerEvent =
  | { type: "sources"; sources: AnswerSourceRef[] }
  | { type: "text"; text: string }
  | { type: "done"; status: AnswerStatus; cached?: boolean };

export interface AnswerSourceRef {
  n: number;
  title: string;
  url: string;
}

/**
 * ok: answered from our pages. no_answer: our pages don't cover it.
 * no_results: nothing to answer from. The rest mean "no answer this time".
 */
export type AnswerStatus = "ok" | "no_answer" | "no_results" | "rate_limited" | "disabled" | "timeout" | "error";
