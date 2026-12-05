/** Content-index builders for unit tests. Ids double as slugs and names unless overridden. */
import type {
  IndexAuthor,
  IndexDestination,
  IndexGuide,
  IndexItinerary,
  IndexPoi,
} from "@/lib/data/index-types";

export const base = {
  summary: null,
  tags: [] as string[],
  image: null,
  shareImage: null,
  lastModified: "2026-12-01T00:00:00Z",
  noindex: false,
};

export const dest = (
  id: string,
  kind: IndexDestination["kind"],
  parentId: string | null,
  extra: Partial<IndexDestination> = {},
): IndexDestination => ({
  ...base,
  type: "destination",
  id,
  kind,
  slug: id,
  name: id,
  label: id,
  parentId,
  path: [id],
  url: `/destinations/${id}`,
  sortOrder: 0,
  lat: null,
  lng: null,
  rating: null,
  ...extra,
});

export const poi = (id: string, placeId: string, extra: Partial<IndexPoi> = {}): IndexPoi => ({
  ...base,
  type: "poi",
  id,
  kind: "attraction",
  category: "beach",
  slug: id,
  name: id,
  label: id,
  destinationId: placeId,
  placeSlug: placeId,
  url: `/attractions/${id}`,
  lat: null,
  lng: null,
  durationMin: null,
  durationMax: null,
  priceMin: null,
  priceMax: null,
  rating: null,
  ...extra,
});

export const guide = (id: string, destinationIds: string[], extra: Partial<IndexGuide> = {}): IndexGuide => ({
  ...base,
  type: "guide",
  id,
  slug: id,
  title: id,
  category: "planning",
  url: `/guides/${id}`,
  primaryDestinationId: null,
  destinationIds,
  ...extra,
});

export const itinerary = (id: string, regionId: string, extra: Partial<IndexItinerary> = {}): IndexItinerary => ({
  ...base,
  type: "itinerary",
  id,
  slug: id,
  title: id,
  days: 5,
  regionId,
  placeIds: [],
  url: `/itineraries/${id}`,
  ...extra,
});

export const author = (id: string, extra: Partial<IndexAuthor> = {}): IndexAuthor => ({
  type: "author",
  id,
  slug: id,
  name: id,
  url: `/team/${id}`,
  lastModified: "2026-11-01T00:00:00Z",
  ...extra,
});
