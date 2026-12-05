import type { ContentIndex } from "@/lib/data/index-types";
import type { ContentType } from "./entities";

/**
 * The editor type of a block/FAQ owner. Destinations and POIs share tables,
 * so their kind (region, place, attraction…) comes from the admin index,
 * which includes drafts.
 */
export function ownerType(index: ContentIndex, kind: string, id: string): ContentType | null {
  switch (kind) {
    case "destination":
      return index.destinations.find((d) => d.id === id)?.kind ?? null;
    case "poi":
      return index.pois.find((p) => p.id === id)?.kind ?? null;
    case "guide":
      return "guide";
    case "itinerary":
      return "itinerary";
    default:
      return null;
  }
}
