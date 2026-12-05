/**
 * The planning catalog: everything the builder may put in a trip, as plain
 * serialisable data. The server loads it from published content
 * (catalog.server.ts) and hands it to the browser, so the editor, the engine
 * and the generator all work from the same list of real places.
 *
 * Unverified facts stay null: a POI without a verified duration has
 * durationMin = null, and the engine shows a clearly labelled planning
 * allowance instead of inventing a number.
 */
import type { DaySlot } from "./schema";

export type TimeOfDay = "sunrise" | "morning" | "afternoon" | "sunset" | "evening" | "night";
export type PoiCategory =
  | "beach"
  | "museum"
  | "historical_site"
  | "viewpoint"
  | "island"
  | "nature"
  | "wildlife"
  | "cave"
  | "waterfall"
  | "park"
  | "market"
  | "water_sport"
  | "dive"
  | "snorkel"
  | "trek"
  | "cruise"
  | "show"
  | "other";
export type TransferMode = "ferry_govt" | "ferry_private" | "flight" | "road" | "boat";

/** Minutes since midnight, [open, close) per weekday 0 (Sun) – 6 (Sat). */
export type OpeningHours = Partial<Record<number, Array<[number, number]>>>;

export interface PlannerPlace {
  id: string;
  slug: string;
  name: string;
  /** "Havelock Island (Swaraj Dweep)" where set. */
  label: string;
  url: string;
  lat: number | null;
  lng: number | null;
  /** Typical road speed on the island (km/h), if an editor has set it. */
  speedKmph: number | null;
  sortOrder: number;
}

export interface PlannerPoi {
  id: string;
  name: string;
  url: string;
  kind: "attraction" | "activity";
  category: PoiCategory;
  placeId: string;
  area: string | null;
  lat: number | null;
  lng: number | null;
  durationMin: number | null;
  durationMax: number | null;
  bestTimes: TimeOfDay[];
  bestMonths: number[];
  closedWeekdays: number[];
  openingHours: OpeningHours | null;
  priceMin: number | null;
  priceMax: number | null;
  requiresBooking: boolean | null;
  permitRequired: boolean | null;
  requiresSwimming: boolean | null;
  minAge: number | null;
  kidFriendly: boolean | null;
  elderlyFriendly: boolean | null;
  mobilityFriendly: boolean | null;
  /** No flying within this many hours afterwards (e.g. scuba). */
  flightBufferHours: number | null;
  tags: string[];
  /** Verified summary text only (no placeholders). */
  summary: string | null;
}

export interface PlannerTransfer {
  id: string;
  mode: TransferMode;
  fromId: string;
  toId: string;
  durationMin: number | null;
  durationMax: number | null;
  priceMin: number | null;
  priceMax: number | null;
  /** Arrive this long before departure (check-in, delays). */
  bufferMinutes: number;
  /** An editor has checked this route against official sources. */
  verified: boolean;
}

export interface PlannerTemplateItem {
  day: number;
  slot: DaySlot;
  poiId: string | null;
  transferId: string | null;
  title: string | null;
  notes: string | null;
}

export interface PlannerTemplate {
  id: string;
  slug: string;
  title: string;
  days: number;
  items: PlannerTemplateItem[];
}

export interface PlannerCatalog {
  places: PlannerPlace[];
  pois: PlannerPoi[];
  transfers: PlannerTransfer[];
  templates: PlannerTemplate[];
}

export const emptyCatalog = (): PlannerCatalog => ({ places: [], pois: [], transfers: [], templates: [] });

export const TRANSFER_MODE_LABELS: Record<TransferMode, string> = {
  ferry_govt: "Government ferry",
  ferry_private: "Private ferry",
  flight: "Flight",
  road: "Road trip",
  boat: "Boat",
};

/** Lookup maps built once per catalog. */
export interface CatalogLookup {
  catalog: PlannerCatalog;
  place: Map<string, PlannerPlace>;
  poi: Map<string, PlannerPoi>;
  transfer: Map<string, PlannerTransfer>;
}

const lookups = new WeakMap<PlannerCatalog, CatalogLookup>();

export function lookup(catalog: PlannerCatalog): CatalogLookup {
  let found = lookups.get(catalog);
  if (!found) {
    found = {
      catalog,
      place: new Map(catalog.places.map((p) => [p.id, p])),
      poi: new Map(catalog.pois.map((p) => [p.id, p])),
      transfer: new Map(catalog.transfers.map((t) => [t.id, t])),
    };
    lookups.set(catalog, found);
  }
  return found;
}

export function transferTitle(t: PlannerTransfer, places: Map<string, PlannerPlace>): string {
  const from = places.get(t.fromId)?.name ?? "?";
  const to = places.get(t.toId)?.name ?? "?";
  return `${TRANSFER_MODE_LABELS[t.mode]}: ${from} to ${to}`;
}

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const toMinutes = (hhmm: unknown): number | null => {
  if (typeof hhmm !== "string") return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : hhmm === "24:00" ? 1440 : null;
};

/**
 * pois.opening_hours, e.g. {"mon": [["09:00", "17:00"]], "todo_verify": true}.
 * Anything still marked todo_verify, or malformed, counts as unknown (null):
 * unverified hours must not produce warnings that look authoritative.
 */
export function parseOpeningHours(value: unknown): OpeningHours | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.todo_verify === true) return null;
  const out: OpeningHours = {};
  let any = false;
  DAY_KEYS.forEach((key, weekday) => {
    const ranges = record[key];
    if (!Array.isArray(ranges)) return;
    const parsed: Array<[number, number]> = [];
    for (const r of ranges) {
      if (!Array.isArray(r) || r.length !== 2) continue;
      const open = toMinutes(r[0]);
      const close = toMinutes(r[1]);
      if (open != null && close != null && close > open) parsed.push([open, close]);
    }
    out[weekday] = parsed;
    any = true;
  });
  return any ? out : null;
}
