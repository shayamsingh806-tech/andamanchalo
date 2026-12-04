/**
 * Cache tags for content reads (lib/data). Publishing or editing a page
 * revalidates its entity tag plus CONTENT_INDEX_TAG (lists, sitemaps,
 * llms.txt, related links). CONTENT_TAG clears everything.
 */
export const CONTENT_TAG = "content";
export const CONTENT_INDEX_TAG = "content-index";
/** Public site_settings rows (robots.txt crawler toggles). */
export const SETTINGS_TAG = "site-settings";

export type EntityType = "destination" | "poi" | "guide" | "itinerary" | "author" | "ratings";

export const entityTag = (type: EntityType, id: string) => `${type}:${id}`;

/** Tags the revalidate webhook accepts. */
export const REVALIDATE_TAG_PATTERN =
  /^(content|content-index|site-settings|(destination|poi|guide|itinerary|author|ratings):[0-9a-f-]{36})$/;
