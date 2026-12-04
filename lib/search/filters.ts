/**
 * Search filters in the URL, merging the visitor's filters with the ones the
 * model read from the query, and labels for filter chips. Pure, so the page,
 * the API routes and tests share one implementation.
 *
 * URL: /search?q=...&type=things-to-do&place=havelock-island&category=beach
 *      &month=12&budget=40000&days=3&traveller=couple&drop=month,place&ai=0
 *
 * `drop` lists AI-read filters the visitor removed; `ai=0` turns AI filters
 * off for this search. A filter in the URL always beats the AI's reading.
 */
import { formatPriceRange, monthLong } from "@/lib/format";
import {
  FILTER_KEYS,
  POI_CATEGORIES,
  RESULT_GROUPS,
  TRAVELLER_TYPES,
  type FilterKey,
  type GroupKey,
  type PoiCategory,
  type SearchFilters,
  type TravellerType,
} from "./types";
import { MAX_QUERY_LENGTH } from "./normalize";

export type SearchParamsRecord = Record<string, string | string[] | undefined>;

export interface SearchState {
  q: string;
  /** Result group tab; null = all groups. */
  group: GroupKey | null;
  /** Filters chosen by the visitor (URL). */
  explicit: SearchFilters;
  /** AI-read filters the visitor removed. */
  drop: FilterKey[];
  /** False when the visitor turned AI filters off (ai=0). */
  ai: boolean;
}

export const PARAM_OF: Record<FilterKey, string> = {
  place: "place",
  category: "category",
  month: "month",
  budgetMaxInr: "budget",
  durationDays: "days",
  travellerType: "traveller",
};

export const CATEGORY_LABELS: Record<PoiCategory, string> = {
  beach: "Beaches",
  museum: "Museums",
  historical_site: "Historical sites",
  viewpoint: "Viewpoints",
  island: "Islands",
  nature: "Nature",
  wildlife: "Wildlife",
  cave: "Caves",
  waterfall: "Waterfalls",
  park: "Parks",
  market: "Markets",
  water_sport: "Water sports",
  dive: "Scuba diving",
  snorkel: "Snorkelling",
  trek: "Treks",
  cruise: "Cruises",
  show: "Shows",
  other: "Other",
};

export const TRAVELLER_LABELS: Record<TravellerType, string> = {
  solo: "Solo",
  couple: "Couples",
  honeymoon: "Honeymoon",
  family: "Families",
  friends: "Friends",
  group: "Groups",
};

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

function intIn(value: string | undefined, min: number, max: number): number | undefined {
  if (!value || !/^\d{1,9}$/.test(value)) return undefined;
  const n = Number(value);
  return n >= min && n <= max ? n : undefined;
}

const isOneOf = <T extends string>(list: readonly T[], value: string | undefined): value is T =>
  value !== undefined && (list as readonly string[]).includes(value);

/** Read and validate the search state from URL params. Invalid values are ignored. */
export function parseSearchParams(params: SearchParamsRecord): SearchState {
  const q = (first(params.q) ?? "").slice(0, MAX_QUERY_LENGTH);
  const type = first(params.type);
  const group = RESULT_GROUPS.some((g) => g.key === type) ? (type as GroupKey) : null;

  const explicit: SearchFilters = {};
  const place = first(params.place);
  if (place && /^[a-z0-9][a-z0-9-]{0,99}$/.test(place)) explicit.place = place;
  const category = first(params.category);
  if (isOneOf(POI_CATEGORIES, category)) explicit.category = category;
  const month = intIn(first(params.month), 1, 12);
  if (month) explicit.month = month;
  const budget = intIn(first(params.budget), 1000, 10_000_000);
  if (budget) explicit.budgetMaxInr = budget;
  const days = intIn(first(params.days), 1, 21);
  if (days) explicit.durationDays = days;
  const traveller = first(params.traveller);
  if (isOneOf(TRAVELLER_TYPES, traveller)) explicit.travellerType = traveller;

  const drop = (first(params.drop) ?? "")
    .split(",")
    .map((d) => FILTER_KEYS.find((key) => PARAM_OF[key] === d.trim()))
    .filter((key): key is FilterKey => key !== undefined);

  return { q, group, explicit, drop: [...new Set(drop)], ai: first(params.ai) !== "0" };
}

/** Visitor's filters win; AI filters fill the gaps unless the visitor dropped them. */
export function mergeFilters(explicit: SearchFilters, ai: SearchFilters, drop: readonly FilterKey[]): SearchFilters {
  const out: Record<string, unknown> = {};
  for (const key of FILTER_KEYS) {
    const value = explicit[key] ?? (drop.includes(key) ? undefined : ai[key]);
    if (value !== undefined) out[key] = value;
  }
  return out as SearchFilters;
}

export const hasFilters = (filters: SearchFilters): boolean => FILTER_KEYS.some((key) => filters[key] !== undefined);

/** The /search URL for a state; default values are left out. */
export function searchHref(state: Partial<SearchState>): string {
  const params = new URLSearchParams();
  if (state.q) params.set("q", state.q);
  if (state.group) params.set("type", state.group);
  for (const key of FILTER_KEYS) {
    const value = state.explicit?.[key];
    if (value !== undefined) params.set(PARAM_OF[key], String(value));
  }
  if (state.drop?.length) params.set("drop", state.drop.map((key) => PARAM_OF[key]).join(","));
  if (state.ai === false) params.set("ai", "0");
  const query = params.toString();
  return query ? `/search?${query}` : "/search";
}

/** Chip text for one filter value. */
export function filterLabel(
  key: FilterKey,
  filters: SearchFilters,
  placeName: (slug: string) => string | undefined,
): string | null {
  switch (key) {
    case "place":
      return filters.place ? (placeName(filters.place) ?? filters.place) : null;
    case "category":
      return filters.category ? CATEGORY_LABELS[filters.category] : null;
    case "month":
      return filters.month ? monthLong(filters.month) : null;
    case "budgetMaxInr":
      return filters.budgetMaxInr ? `Under ${formatPriceRange(filters.budgetMaxInr, null)}` : null;
    case "durationDays":
      return filters.durationDays ? `Up to ${filters.durationDays} ${filters.durationDays === 1 ? "day" : "days"}` : null;
    case "travellerType":
      return filters.travellerType ? TRAVELLER_LABELS[filters.travellerType] : null;
  }
}

/**
 * "Turn this into an itinerary": the itinerary builder (Phase 4) starts from
 * the query and the filters in effect.
 */
export function itineraryBuilderHref(builderPath: string, q: string, filters: SearchFilters): string {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  for (const key of FILTER_KEYS) {
    if (key === "category") continue; // a builder trip isn't limited to one kind of activity
    const value = filters[key];
    if (value !== undefined) params.set(PARAM_OF[key], String(value));
  }
  const query = params.toString();
  return query ? `${builderPath}?${query}` : builderPath;
}
