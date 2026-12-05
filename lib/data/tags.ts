/**
 * Cache tags for content reads (lib/data). Publishing or editing a page
 * revalidates its entity tag plus CONTENT_INDEX_TAG (lists, sitemaps,
 * llms.txt, related links). CONTENT_TAG clears everything.
 */
export const CONTENT_TAG = "content";
export const CONTENT_INDEX_TAG = "content-index";
/** Public site_settings rows (robots.txt crawler toggles, WhatsApp number, analytics IDs). */
export const SETTINGS_TAG = "site-settings";
/** The redirects table (old URLs to new ones). */
export const REDIRECTS_TAG = "redirects";
/** Licences, associations and partners shown on /about and in the footer. */
export const PARTNERS_TAG = "partners";

/** Approved traveller stories: the /stories list, place-page teasers, the sitemap. */
export const STORIES_TAG = "stories";
/** Approved reviews across the site (the /reviews hub, company reviews). */
export const REVIEWS_TAG = "reviews";

/**
 * "ratings:<target>" covers a target's aggregate and its review lists (the
 * target is a destination or POI id, or "company"). "story:<id>" is one
 * story page; "traveller:<user id>" is one public profile.
 */
export type EntityType = "destination" | "poi" | "guide" | "itinerary" | "author" | "ratings" | "story" | "traveller";

export const entityTag = (type: EntityType, id: string) => `${type}:${id}`;

/** Tags the revalidate webhook accepts. */
export const REVALIDATE_TAG_PATTERN =
  /^(content|content-index|site-settings|redirects|partners|stories|reviews|ratings:company|(destination|poi|guide|itinerary|author|ratings|story|traveller):[0-9a-f-]{36})$/;
