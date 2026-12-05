import type { BlockType, Source } from "@/lib/content/blocks";
import type { Enums, Json } from "@/lib/supabase/database.types";
import type { ContentType } from "./entities";

/** Shapes the admin reads and the client editors receive (no server imports). */

export interface AdminMedia {
  id: string;
  url: string;
  alt: string;
  caption: string | null;
  credit: string | null;
  creditUrl: string | null;
  license: string | null;
  isStock: boolean;
  width: number | null;
  height: number | null;
}

export interface AdminBlock {
  id: string;
  type: BlockType;
  heading: string | null;
  data: Json;
  position: number;
  verifiedAt: string | null;
  needsVerification: boolean;
  sources: Source[];
}

export interface AdminFaq {
  id: string;
  question: string;
  answer: string;
  position: number;
  verifiedAt: string | null;
  needsVerification: boolean;
}

export interface AdminItineraryItem {
  day: number;
  slot: Enums<"day_slot">;
  position: number;
  poi_id: string | null;
  transfer_route_id: string | null;
  custom_title: string | null;
  notes: string | null;
  start_time: string | null;
  duration_minutes: number | null;
}

export interface EditorData {
  type: ContentType;
  id: string;
  name: string;
  slug: string;
  /** Authors are active ("published") or inactive ("archived"). */
  status: Enums<"content_status">;
  publishedAt: string | null;
  updatedAt: string;
  contentUpdatedAt: string | null;
  /** The whole row, for the details form. */
  row: Record<string, unknown>;
  body: Json | null;
  sources: Source[];
  blocks: AdminBlock[];
  faqs: AdminFaq[];
  hero: AdminMedia | null;
  og: AdminMedia | null;
  /** Images used by gallery blocks, by id. */
  blockMedia: Record<string, AdminMedia>;
  tagIds: string[];
  /** Guides: places the guide covers. */
  destinationIds: string[];
  items: AdminItineraryItem[];
  path: string | null;
}

export interface Option {
  value: string;
  label: string;
}

export interface EditorOptions {
  authors: Option[];
  countries: Option[];
  regions: Option[];
  places: Option[];
  regionsAndPlaces: Option[];
  tags: Option[];
  pois: Option[];
  transfers: Option[];
}
