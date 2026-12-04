/**
 * Related-links engine (spec §5: "same region, shared tags and nearby
 * coordinates"). A pure function over the cached content index, so it costs no
 * extra queries and every page's related links are static.
 *
 * Score for a candidate page:
 *   +3  same region
 *   +2  shares a place (a POI in the place, a guide/itinerary about it, ...)
 *   +1  per shared interest tag (at most +3)
 *   +1  same POI category (beach next to beach)
 *   +2 / +1  within 10 km / 30 km (only when both have coordinates)
 * Ties break by name so output is stable between builds.
 */
import type { ContentIndex, IndexDestination, IndexEntry } from "@/lib/data/index-types";

export interface Related<T extends IndexEntry = IndexEntry> {
  entry: T;
  score: number;
}

const EARTH_KM = 6371;

/** Great-circle distance in km (same formula as private.haversine_km). */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

interface Footprint {
  places: Set<string>;
  regions: Set<string>;
  lat: number | null;
  lng: number | null;
}

function footprint(entry: IndexEntry, destinations: Map<string, IndexDestination>): Footprint {
  const places = new Set<string>();
  const regions = new Set<string>();
  const addPlace = (id: string | null | undefined) => {
    const d = id ? destinations.get(id) : undefined;
    if (!d) return;
    if (d.kind === "place") {
      places.add(d.id);
      if (d.parentId) regions.add(d.parentId);
    } else if (d.kind === "region") {
      regions.add(d.id);
    }
  };
  let lat: number | null = null;
  let lng: number | null = null;
  switch (entry.type) {
    case "destination":
      addPlace(entry.id);
      lat = entry.lat;
      lng = entry.lng;
      break;
    case "poi":
      addPlace(entry.destinationId);
      lat = entry.lat;
      lng = entry.lng;
      break;
    case "guide":
      addPlace(entry.primaryDestinationId);
      entry.destinationIds.forEach(addPlace);
      break;
    case "itinerary":
      addPlace(entry.regionId);
      entry.placeIds.forEach(addPlace);
      break;
  }
  return { places, regions, lat, lng };
}

const overlaps = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));
const nameOf = (e: IndexEntry) => (e.type === "guide" || e.type === "itinerary" ? e.title : e.name);

export function scoreRelated(
  target: IndexEntry,
  candidate: IndexEntry,
  destinations: Map<string, IndexDestination>,
): number {
  const a = footprint(target, destinations);
  const b = footprint(candidate, destinations);
  let score = 0;
  if (overlaps(a.regions, b.regions)) score += 3;
  if (overlaps(a.places, b.places)) score += 2;
  const sharedTags = target.tags.filter((t) => candidate.tags.includes(t)).length;
  score += Math.min(sharedTags, 3);
  if (target.type === "poi" && candidate.type === "poi" && target.category === candidate.category) score += 1;
  if (a.lat != null && a.lng != null && b.lat != null && b.lng != null) {
    const km = haversineKm(a.lat, a.lng, b.lat, b.lng);
    if (km <= 10) score += 2;
    else if (km <= 30) score += 1;
  }
  return score;
}

/** Ranked related pages of the given types (excluding the page itself, countries and regions). */
export function relatedEntries<T extends IndexEntry["type"]>(
  index: ContentIndex,
  target: IndexEntry,
  types: readonly T[],
  max = 6,
): Array<Related<Extract<IndexEntry, { type: T }>>> {
  const destinations = new Map(index.destinations.map((d) => [d.id, d]));
  const pools: IndexEntry[] = [
    ...index.destinations.filter((d) => d.kind === "place"),
    ...index.pois,
    ...index.guides,
    ...index.itineraries,
  ];
  return pools
    .filter((e): e is Extract<IndexEntry, { type: T }> => (types as readonly string[]).includes(e.type))
    .filter((e) => !(e.type === target.type && e.id === target.id) && !e.noindex)
    .map((entry) => ({ entry, score: scoreRelated(target, entry, destinations) }))
    .filter((r) => r.score > 0)
    .sort((x, y) => y.score - x.score || nameOf(x.entry).localeCompare(nameOf(y.entry)))
    .slice(0, max);
}
