/**
 * URL builders for every content type. These MUST stay in sync with the
 * database's private.destination_path()/private.poi_path() (used to create
 * automatic 301s) and with the folders under app/(site)/. Tested in
 * tests/unit/routes.test.ts.
 */

export const routes = {
  home: "/",
  destinations: "/destinations",
  /** /destinations/india/andaman-and-nicobar-islands/havelock-island */
  destination: (slugPath: readonly string[]) => `/destinations/${slugPath.join("/")}`,
  thingsToDo: (placeSlug: string) => `/things-to-do/${placeSlug}`,
  activity: (placeSlug: string, activitySlug: string) => `/things-to-do/${placeSlug}/${activitySlug}`,
  attraction: (slug: string) => `/attractions/${slug}`,
  itineraries: "/itineraries",
  itinerary: (slug: string) => `/itineraries/${slug}`,
  guides: "/guides",
  guide: (slug: string) => `/guides/${slug}`,
  stories: "/stories",
  story: (slug: string) => `/stories/${slug}`,
  reviews: "/reviews",
  /** Write or edit your review: ?poi=<id>, ?destination=<id> or ?company=1 */
  writeReview: (target: { type: "poi" | "destination"; id: string } | { type: "company" }) =>
    target.type === "company" ? "/reviews/write?company=1" : `/reviews/write?${target.type}=${target.id}`,
  /** New story, or ?id=<story id> to edit one of yours. */
  writeStory: (id?: string) => (id ? `/stories/write?id=${id}` : "/stories/write"),
  traveller: (username: string) => `/travellers/${username}`,
  search: "/search",
  itineraryBuilder: "/itinerary-builder",
  sharedTrip: (shareId: string) => `/trip/${shareId}`,
  author: (slug: string) => `/team/${slug}`,
  login: "/login",
  account: "/account",
  myTrips: "/account/trips",
  myReviews: "/account/reviews",
  myStories: "/account/stories",
  /** JSON download of everything linked to the account. */
  accountExport: "/account/export",
  admin: "/admin",
  moderation: "/admin/moderation",
  /** Content lists and editors: /admin/content/place, /admin/content/place/<id>?tab=seo */
  adminContent: (type: string) => `/admin/content/${type}`,
  adminEdit: (type: string, id: string, tab?: string) => `/admin/content/${type}/${id}${tab ? `?tab=${tab}` : ""}`,
  adminFaqs: "/admin/faqs",
  adminStale: "/admin/stale",
  adminRedirects: "/admin/redirects",
  adminInsights: "/admin/insights",
  adminLeads: "/admin/leads",
  adminLead: (id: string) => `/admin/leads/${id}`,
  adminLeadsExport: "/admin/leads/export",
  adminSettings: "/admin/settings",
  adminTeam: "/admin/team",
  adminPartners: "/admin/partners",
  about: "/about",
  contact: "/contact",
  howWeReview: "/how-we-review",
  editorialPolicy: "/editorial-policy",
  privacy: "/privacy-policy",
  terms: "/terms",
  cancellation: "/cancellation-refund-policy",
  cookies: "/cookie-policy",
} as const;

/** The Andaman region path segments, shared by navigation and seed. */
export const ANDAMAN_REGION_PATH = ["india", "andaman-and-nicobar-islands"] as const;
export const andamanPlace = (placeSlug: string) => routes.destination([...ANDAMAN_REGION_PATH, placeSlug]);

/**
 * Only allow same-origin relative redirects ("/account/trips?x=1"), never
 * "//evil.com", "/\\evil.com", "https://..." or anything with control chars.
 */
export function safeNextPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  try {
    const url = new URL(value, "http://localhost");
    if (url.origin !== "http://localhost") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
