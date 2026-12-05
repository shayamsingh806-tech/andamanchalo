/**
 * The content index: a lightweight, cached list of every published page.
 * It feeds static params, sitemaps, llms.txt, breadcrumbs, menus and the
 * related-links engine, so those never need their own queries.
 */
import type { Enums } from "@/lib/supabase/database.types";

export interface IndexImage {
  url: string;
  alt: string;
}

export interface IndexRating {
  count: number;
  average: number | null;
}

interface IndexBase {
  id: string;
  slug: string;
  /** Canonical path, e.g. "/attractions/radhanagar-beach". */
  url: string;
  summary: string | null;
  tags: string[];
  image: IndexImage | null;
  /** Photo for the share card: the social image set in the SEO panel, else the hero. */
  shareImage: IndexImage | null;
  /** Latest change to the page or any of its blocks/FAQs (sitemap lastmod). */
  lastModified: string;
}

export interface IndexDestination extends IndexBase {
  type: "destination";
  kind: Enums<"destination_kind">;
  name: string;
  /** "Havelock Island (Swaraj Dweep)" where set, else name. */
  label: string;
  parentId: string | null;
  /** Slug path from the country down, e.g. ["india", "andaman-and-nicobar-islands", "port-blair"]. */
  path: string[];
  sortOrder: number;
  lat: number | null;
  lng: number | null;
  noindex: boolean;
  /** From our own moderated reviews; null until there is at least one. */
  rating: IndexRating | null;
}

export interface IndexPoi extends IndexBase {
  type: "poi";
  kind: Enums<"poi_kind">;
  category: Enums<"poi_category">;
  name: string;
  label: string;
  destinationId: string;
  placeSlug: string;
  lat: number | null;
  lng: number | null;
  noindex: boolean;
  durationMin: number | null;
  durationMax: number | null;
  priceMin: number | null;
  priceMax: number | null;
  rating: IndexRating | null;
}

export interface IndexGuide extends IndexBase {
  type: "guide";
  title: string;
  category: string;
  primaryDestinationId: string | null;
  destinationIds: string[];
  noindex: boolean;
}

export interface IndexItinerary extends IndexBase {
  type: "itinerary";
  title: string;
  days: number;
  regionId: string;
  /** Places visited (from the items' attractions/activities and transfers). */
  placeIds: string[];
  noindex: boolean;
}

export interface IndexAuthor {
  type: "author";
  id: string;
  slug: string;
  name: string;
  url: string;
  lastModified: string;
}

export type IndexEntry = IndexDestination | IndexPoi | IndexGuide | IndexItinerary;

export interface ContentIndex {
  destinations: IndexDestination[];
  pois: IndexPoi[];
  guides: IndexGuide[];
  itineraries: IndexItinerary[];
  authors: IndexAuthor[];
}

export const emptyIndex = (): ContentIndex => ({
  destinations: [],
  pois: [],
  guides: [],
  itineraries: [],
  authors: [],
});
