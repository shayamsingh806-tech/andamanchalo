/**
 * Build the search_documents row for one page.
 *
 * The text is the page's verified text, exactly as llms-full.txt publishes it
 * (lib/seo/llms.ts pageTextLines): placeholders removed, FAQs with any
 * placeholder left out. Search results and AI answers therefore can't surface
 * an unverified fact the page itself hides in production.
 *
 * Pure apart from hashing: the indexer (lib/search/indexer.ts) loads the
 * content and writes the row.
 */
import { createHash } from "node:crypto";
import { publicText } from "@/lib/content/todo";
import type { ContentIndex, IndexDestination, IndexEntry } from "@/lib/data/index-types";
import type { DestinationPage, EditorialPage, GuidePage, ItineraryPage, PoiPage } from "@/lib/data/pages";
import { pageTextLines, toLlmsPage } from "@/lib/seo/llms";
import type { SearchEntity, TravellerType } from "./types";

/** Columns the indexer writes (id, tsv and indexed_at are set by the database). */
export interface SearchDocumentInput {
  entity_type: SearchEntity;
  entity_id: string;
  url: string;
  title: string;
  summary: string | null;
  body_text: string;
  kind: string | null;
  category: string | null;
  destination_id: string | null;
  region_id: string | null;
  place_ids: string[];
  months: number[];
  traveller_types: TravellerType[];
  budget_min_inr: number | null;
  budget_max_inr: number | null;
  duration_days: number | null;
  duration_minutes: number | null;
  tags: string[];
  lat: number | null;
  lng: number | null;
  rating_avg: number | null;
  /** Public URL of the page's hero image. */
  image_path: string | null;
  content_hash: string;
}

export type IndexedPage =
  | { entry: Extract<IndexEntry, { type: "destination" }>; page: DestinationPage }
  | { entry: Extract<IndexEntry, { type: "poi" }>; page: PoiPage }
  | { entry: Extract<IndexEntry, { type: "guide" }>; page: GuidePage }
  | { entry: Extract<IndexEntry, { type: "itinerary" }>; page: ItineraryPage };

/** The search_entity name of a content-index entry type. */
export const ENTITY_OF = {
  destination: "destination",
  poi: "poi",
  guide: "guide",
  itinerary: "itinerary_template",
} as const satisfies Record<IndexEntry["type"], SearchEntity>;

/** Pages that never appear in site search: the country page (it is /destinations) and noindex pages. */
export function isSearchable(entry: IndexEntry): boolean {
  if (entry.noindex) return false;
  return !(entry.type === "destination" && entry.kind === "country");
}

function regionOf(index: ContentIndex, destinationId: string | null | undefined): string | null {
  let node = index.destinations.find((d) => d.id === destinationId);
  for (let depth = 0; node && depth < 5; depth++) {
    if (node.kind === "region") return node.id;
    node = index.destinations.find((d) => d.id === node!.parentId);
  }
  return null;
}

const placeIdsIn = (index: ContentIndex, ids: ReadonlyArray<string | null>): string[] => {
  const places = new Set(index.destinations.filter((d) => d.kind === "place").map((d) => d.id));
  return [...new Set(ids.filter((id): id is string => id !== null && places.has(id)))];
};

/** "scuba-snorkelling" -> "scuba snorkelling", so tag words are searchable. */
const tagWords = (tags: readonly string[]) => tags.map((t) => t.replace(/-/g, " "));

const unique = (values: ReadonlyArray<string | null | undefined>): string[] => [
  ...new Set(values.map((v) => v?.trim()).filter((v): v is string => Boolean(v))),
];

/** "Day 1: Cellular Jail, Corbyn's Cove" lines from an itinerary's items (verified text only). */
function itineraryDayLines(page: ItineraryPage, index: ContentIndex): string[] {
  const poiName = new Map(index.pois.map((p) => [p.id, p.label]));
  const byDay = new Map<number, string[]>();
  for (const item of page.items) {
    const name = item.poiId ? poiName.get(item.poiId) : publicText(item.customTitle);
    const note = publicText(item.notes);
    // Trailing full stops would read "flight.; Cellular Jail" once joined.
    const text = [name, note].filter(Boolean).join(": ").replace(/[\s.;]+$/, "");
    if (!text) continue;
    byDay.set(item.day, [...(byDay.get(item.day) ?? []), text]);
  }
  return [...byDay].sort(([a], [b]) => a - b).map(([day, parts]) => `Day ${day}: ${parts.join("; ")}`);
}

function hashOf(doc: Omit<SearchDocumentInput, "content_hash">): string {
  return createHash("sha256").update(JSON.stringify(doc)).digest("hex");
}

/** The row for a page, or null when the page should not be in search. */
export function buildSearchDocument({ entry, page }: IndexedPage, index: ContentIndex): SearchDocumentInput | null {
  if (!isSearchable(entry)) return null;

  const lines = pageTextLines(toLlmsPage(entry, page as EditorialPage));
  const common = {
    entity_type: ENTITY_OF[entry.type],
    entity_id: entry.id,
    url: entry.url,
    summary: publicText(entry.summary) ?? publicText(page.quickAnswer),
    image_path: entry.image?.url ?? null,
    months: [] as number[],
    traveller_types: [] as TravellerType[],
    budget_min_inr: null as number | null,
    budget_max_inr: null as number | null,
    duration_days: null as number | null,
    duration_minutes: null as number | null,
    lat: null as number | null,
    lng: null as number | null,
    rating_avg: null as number | null,
  };

  let doc: Omit<SearchDocumentInput, "content_hash">;
  switch (entry.type) {
    case "destination": {
      const p = page as DestinationPage;
      const dest = entry as IndexDestination;
      doc = {
        ...common,
        title: dest.label,
        body_text: lines.join("\n"),
        kind: dest.kind,
        category: null,
        destination_id: dest.kind === "place" ? dest.id : null,
        region_id: dest.kind === "region" ? dest.id : regionOf(index, dest.parentId),
        place_ids: dest.kind === "place" ? [dest.id] : [],
        tags: unique([...(dest.label !== dest.name ? [dest.name] : []), ...p.altNames, ...tagWords(dest.tags)]),
        lat: dest.lat,
        lng: dest.lng,
        rating_avg: dest.rating?.average ?? null,
      };
      break;
    }
    case "poi": {
      const p = page as PoiPage;
      doc = {
        ...common,
        title: entry.label,
        body_text: lines.join("\n"),
        kind: entry.kind,
        category: entry.category,
        destination_id: entry.destinationId,
        region_id: regionOf(index, entry.destinationId),
        place_ids: [entry.destinationId],
        months: [...p.bestMonths].sort((a, b) => a - b),
        budget_min_inr: entry.priceMin,
        budget_max_inr: entry.priceMax,
        duration_minutes: entry.durationMin,
        tags: unique([...(entry.label !== entry.name ? [entry.name] : []), ...p.altNames, ...tagWords(entry.tags)]),
        lat: entry.lat,
        lng: entry.lng,
        rating_avg: entry.rating?.average ?? null,
      };
      break;
    }
    case "guide": {
      const places = placeIdsIn(index, [entry.primaryDestinationId, ...entry.destinationIds]);
      doc = {
        ...common,
        title: entry.title,
        body_text: lines.join("\n"),
        kind: entry.category,
        category: entry.category,
        destination_id: places.includes(entry.primaryDestinationId ?? "") ? entry.primaryDestinationId : null,
        region_id: regionOf(index, entry.primaryDestinationId ?? entry.destinationIds[0]),
        place_ids: places,
        tags: unique(tagWords([entry.category, ...entry.tags])),
      };
      break;
    }
    case "itinerary": {
      const p = page as ItineraryPage;
      doc = {
        ...common,
        title: entry.title,
        body_text: [...lines, ...itineraryDayLines(p, index)].join("\n"),
        kind: null,
        category: null,
        destination_id: null,
        region_id: entry.regionId,
        place_ids: placeIdsIn(index, entry.placeIds),
        traveller_types: [...p.travellerTypes].sort(),
        budget_min_inr: p.estCostMin,
        budget_max_inr: p.estCostMax,
        duration_days: entry.days,
        tags: unique(tagWords([...entry.tags, ...p.travellerTypes])),
      };
      break;
    }
  }
  return { ...doc, content_hash: hashOf(doc) };
}
