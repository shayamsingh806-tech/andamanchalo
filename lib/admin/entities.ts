import type { EntityType } from "@/lib/data/tags";
import type { Enums } from "@/lib/supabase/database.types";

/*
 * The content types the admin panel edits (spec §11): countries, regions and
 * places (destinations), attractions and activities (pois), guides, sample
 * itineraries and authors. FAQs and fact blocks belong to one of these and
 * are edited inside its editor. Shared by server and client code.
 */

export const CONTENT_TYPES = ["country", "region", "place", "attraction", "activity", "guide", "itinerary", "author"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export type ContentTable = "destinations" | "pois" | "guides" | "itinerary_templates" | "authors";

/** Editor tabs. Editorial types have all but "items"/"bio"; authors have details, bio and photo. */
export const EDITOR_TABS = ["details", "body", "blocks", "faqs", "media", "items", "seo", "publish"] as const;
export type EditorTab = (typeof EDITOR_TABS)[number];

export interface ContentTypeInfo {
  label: string;
  plural: string;
  table: ContentTable;
  /** Cache tag family for entityTag(). */
  tag: EntityType;
  /** destinations.kind or pois.kind for the types that share a table. */
  kind?: Enums<"destination_kind"> | Enums<"poi_kind">;
  /** The column holding the page name. */
  nameColumn: "name" | "title";
  tabs: readonly EditorTab[];
  /** Owner column on content_blocks, faqs and media_attachments. */
  ownerColumn?: "destination_id" | "poi_id" | "guide_id" | "itinerary_template_id";
}

const EDITORIAL_TABS = ["details", "body", "blocks", "faqs", "media", "seo", "publish"] as const;

export const CONTENT_TYPE_INFO: Record<ContentType, ContentTypeInfo> = {
  country: { label: "Country", plural: "Countries", table: "destinations", tag: "destination", kind: "country", nameColumn: "name", tabs: EDITORIAL_TABS, ownerColumn: "destination_id" },
  region: { label: "Region", plural: "Regions", table: "destinations", tag: "destination", kind: "region", nameColumn: "name", tabs: EDITORIAL_TABS, ownerColumn: "destination_id" },
  place: { label: "Place", plural: "Places", table: "destinations", tag: "destination", kind: "place", nameColumn: "name", tabs: EDITORIAL_TABS, ownerColumn: "destination_id" },
  attraction: { label: "Attraction", plural: "Attractions", table: "pois", tag: "poi", kind: "attraction", nameColumn: "name", tabs: EDITORIAL_TABS, ownerColumn: "poi_id" },
  activity: { label: "Activity", plural: "Activities", table: "pois", tag: "poi", kind: "activity", nameColumn: "name", tabs: EDITORIAL_TABS, ownerColumn: "poi_id" },
  guide: { label: "Guide", plural: "Guides", table: "guides", tag: "guide", nameColumn: "title", tabs: EDITORIAL_TABS, ownerColumn: "guide_id" },
  itinerary: {
    label: "Sample itinerary",
    plural: "Sample itineraries",
    table: "itinerary_templates",
    tag: "itinerary",
    nameColumn: "title",
    tabs: ["details", "items", "body", "blocks", "faqs", "media", "seo", "publish"],
    ownerColumn: "itinerary_template_id",
  },
  author: { label: "Author", plural: "Authors", table: "authors", tag: "author", nameColumn: "name", tabs: ["details", "body", "media"] },
};

export const TAB_LABELS: Record<EditorTab, string> = {
  details: "Details",
  body: "Body",
  blocks: "Fact blocks",
  faqs: "FAQs",
  media: "Images",
  items: "Days and stops",
  seo: "SEO",
  publish: "Publishing",
};

export const isContentType = (v: unknown): v is ContentType => CONTENT_TYPES.includes(v as ContentType);

export const STATUS_LABELS: Record<Enums<"content_status">, string> = {
  draft: "Draft",
  in_review: "In review",
  published: "Published",
  archived: "Archived",
};

/** Lowercase words joined by hyphens, as the database requires. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}
