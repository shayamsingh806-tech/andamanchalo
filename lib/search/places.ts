import type { ContentIndex, IndexDestination } from "@/lib/data/index-types";
import type { PlaceOption } from "./prompts";

/**
 * Places a search can be narrowed to: published, indexable destinations of
 * kind "place" (islands, towns). Regions and the country are not filters.
 */
export function searchablePlaces(index: ContentIndex): IndexDestination[] {
  return index.destinations.filter((d) => d.kind === "place" && !d.noindex);
}

/** "Havelock Island (Swaraj Dweep)" -> ["Swaraj Dweep"]. */
function aliasesOf(place: IndexDestination): string[] {
  const inParens = [...place.label.matchAll(/\(([^)]+)\)/g)].flatMap((m) => m[1]!.split(/[/,]/));
  return [...new Set(inParens.map((a) => a.trim()).filter((a) => a && a !== place.name))];
}

/** Place list for the query-understanding prompt and the mock parser. */
export function placeOptions(index: ContentIndex): PlaceOption[] {
  return searchablePlaces(index).map((p) => ({ slug: p.slug, name: p.name, aliases: aliasesOf(p) }));
}

export function placeBySlug(index: ContentIndex, slug: string | undefined): IndexDestination | null {
  if (!slug) return null;
  return searchablePlaces(index).find((p) => p.slug === slug) ?? null;
}
