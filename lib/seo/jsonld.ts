/**
 * JSON-LD structured data: one builder per schema.org type (spec §5), each
 * validated with zod before it is rendered.
 *
 * Rules enforced here:
 * - No TODO-VERIFY text ever appears in structured data: free text goes
 *   through publicText(), and the schemas reject any placeholder that slips
 *   through.
 * - URLs are absolute.
 * - Review / AggregateRating: see aggregateRatingFor() below.
 */
import { z } from "zod";
import { hasTodo, publicText } from "@/lib/content/todo";
import { siteUrl } from "@/lib/env";
import { site } from "@/lib/site";

/* ---- primitives --------------------------------------------------------- */

const absoluteUrl = z.string().regex(/^https?:\/\/\S+$/, "must be an absolute URL");
const text = z
  .string()
  .trim()
  .min(1)
  .refine((v) => !hasTodo(v), "TODO-VERIFY placeholder in structured data");
const isoDate = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "must be an ISO date");
const context = z.literal("https://schema.org");

const named = z.object({ "@type": z.string(), name: text, url: absoluteUrl.optional() });
const geo = z.object({
  "@type": z.literal("GeoCoordinates"),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
const agent = z.object({
  "@type": z.enum(["Person", "Organization"]),
  name: text,
  url: absoluteUrl.optional(),
  jobTitle: text.optional(),
  image: absoluteUrl.optional(),
  sameAs: z.array(absoluteUrl).optional(),
  description: text.optional(),
});
const aggregateRating = z.object({
  "@type": z.literal("AggregateRating"),
  ratingValue: z.number().min(1).max(5),
  reviewCount: z.number().int().min(1),
  bestRating: z.literal(5),
  worstRating: z.literal(1),
});
const review = z.object({
  "@type": z.literal("Review"),
  name: text.max(120),
  reviewBody: text.max(5000),
  datePublished: isoDate.optional(),
  author: z.object({ "@type": z.literal("Person"), name: text, url: absoluteUrl.optional() }),
  reviewRating: z.object({
    "@type": z.literal("Rating"),
    ratingValue: z.number().int().min(1).max(5),
    bestRating: z.literal(5),
    worstRating: z.literal(1),
  }),
});
const publisher = z.object({
  "@type": z.literal("Organization"),
  "@id": absoluteUrl,
  name: text,
  logo: z.object({ "@type": z.literal("ImageObject"), url: absoluteUrl }),
});

/* ---- schemas ------------------------------------------------------------ */

/** AboutPage and ContactPage: a page about the organisation, inside the website. */
const webPage = <T extends string>(type: T) =>
  z.object({
    "@context": context,
    "@type": z.literal(type),
    "@id": absoluteUrl,
    url: absoluteUrl,
    name: text,
    description: text.optional(),
    inLanguage: z.literal("en-IN"),
    isPartOf: z.object({ "@id": absoluteUrl }),
    about: z.object({ "@id": absoluteUrl }),
    dateModified: isoDate.optional(),
  });

export const schemas = {
  AboutPage: webPage("AboutPage"),
  ContactPage: webPage("ContactPage"),
  Organization: z.object({
    "@context": context,
    "@type": z.literal("Organization"),
    "@id": absoluteUrl,
    name: text,
    url: absoluteUrl,
    logo: z.object({ "@type": z.literal("ImageObject"), url: absoluteUrl }),
    description: text.optional(),
    sameAs: z.array(absoluteUrl).optional(),
  }),
  WebSite: z.object({
    "@context": context,
    "@type": z.literal("WebSite"),
    "@id": absoluteUrl,
    name: text,
    url: absoluteUrl,
    inLanguage: z.literal("en-IN"),
    publisher: z.object({ "@id": absoluteUrl }),
    potentialAction: z.object({
      "@type": z.literal("SearchAction"),
      target: z.object({
        "@type": z.literal("EntryPoint"),
        urlTemplate: z.string().regex(/^https?:\/\/\S+\{search_term_string\}$/),
      }),
      "query-input": z.literal("required name=search_term_string"),
    }),
  }),
  TouristDestination: z.object({
    "@context": context,
    "@type": z.literal("TouristDestination"),
    name: text,
    alternateName: z.array(text).optional(),
    description: text.optional(),
    url: absoluteUrl,
    image: absoluteUrl.optional(),
    geo: geo.optional(),
    containedInPlace: named.optional(),
    sameAs: z.array(absoluteUrl).optional(),
    includesAttraction: z.array(named).max(100).optional(),
  }),
  TouristAttraction: z.object({
    "@context": context,
    "@type": z.literal("TouristAttraction"),
    name: text,
    alternateName: z.array(text).optional(),
    description: text.optional(),
    url: absoluteUrl,
    image: absoluteUrl.optional(),
    geo: geo.optional(),
    containedInPlace: named.optional(),
    sameAs: z.array(absoluteUrl).optional(),
    aggregateRating: aggregateRating.optional(),
    review: z.array(review).max(10).optional(),
  }),
  TouristTrip: z.object({
    "@context": context,
    "@type": z.literal("TouristTrip"),
    name: text,
    description: text.optional(),
    url: absoluteUrl,
    touristType: z.array(text).optional(),
    itinerary: z.object({
      "@type": z.literal("ItemList"),
      numberOfItems: z.number().int().min(1),
      itemListElement: z
        .array(z.object({ "@type": z.literal("ListItem"), position: z.number().int().min(1), item: named }))
        .min(1),
    }),
  }),
  FAQPage: z.object({
    "@context": context,
    "@type": z.literal("FAQPage"),
    mainEntity: z
      .array(
        z.object({
          "@type": z.literal("Question"),
          name: text,
          acceptedAnswer: z.object({ "@type": z.literal("Answer"), text }),
        }),
      )
      .min(1),
  }),
  BreadcrumbList: z.object({
    "@context": context,
    "@type": z.literal("BreadcrumbList"),
    itemListElement: z
      .array(
        z.object({
          "@type": z.literal("ListItem"),
          position: z.number().int().min(1),
          name: text,
          item: absoluteUrl,
        }),
      )
      .min(1),
  }),
  Article: z.object({
    "@context": context,
    "@type": z.literal("Article"),
    headline: text.max(110),
    description: text.optional(),
    image: absoluteUrl.optional(),
    datePublished: isoDate.optional(),
    dateModified: isoDate,
    author: agent,
    publisher,
    mainEntityOfPage: absoluteUrl,
    inLanguage: z.literal("en-IN"),
  }),
  ProfilePage: z.object({
    "@context": context,
    "@type": z.literal("ProfilePage"),
    url: absoluteUrl,
    dateModified: isoDate.optional(),
    mainEntity: agent,
  }),
} as const;

export type JsonLdType = keyof typeof schemas;
export type JsonLd<T extends JsonLdType = JsonLdType> = z.infer<(typeof schemas)[T]>;

/**
 * Validate before rendering. Development and tests throw, so mistakes are
 * caught early; production logs and omits the block rather than breaking the
 * page.
 */
export function validateJsonLd<T extends JsonLdType>(type: T, data: unknown): JsonLd<T> | null {
  const result = schemas[type].safeParse(data);
  if (result.success) return result.data as JsonLd<T>;
  const message = `Invalid ${type} JSON-LD: ${result.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`;
  if (process.env.NODE_ENV !== "production") throw new Error(message);
  console.error(message);
  return null;
}

/* ---- helpers ------------------------------------------------------------ */

export const absolute = (path: string) => (/^https?:\/\//.test(path) ? path : `${siteUrl}${path}`);
const ORG_ID = `${siteUrl}/#organization`;
const LOGO_URL = `${siteUrl}/logo.png`;
const clean = (v: string | null | undefined) => publicText(v) ?? undefined;
const cleanList = (values: readonly string[] | undefined) => {
  const out = (values ?? []).map((v) => publicText(v)).filter((v): v is string => Boolean(v));
  return out.length ? out : undefined;
};
const geoOf = (lat: number | null, lng: number | null) =>
  lat != null && lng != null ? { "@type": "GeoCoordinates" as const, latitude: lat, longitude: lng } : undefined;
const httpsOnly = (urls: readonly string[] | undefined) => {
  const out = (urls ?? []).filter((u) => /^https:\/\//.test(u));
  return out.length ? out : undefined;
};

const publisherRef = {
  "@type": "Organization" as const,
  "@id": ORG_ID,
  name: site.name,
  logo: { "@type": "ImageObject" as const, url: LOGO_URL },
};

export interface AgentInput {
  name: string;
  slug: string;
  /** Profile page path; defaults to the team page /team/<slug>. */
  path?: string;
  isTeam: boolean;
  jobTitle?: string | null;
  photoUrl?: string | null;
  sameAs?: string[];
  description?: string | null;
}

/** A team byline is an Organization, never presented as a person. */
function agentOf(a: AgentInput) {
  return {
    "@type": a.isTeam ? ("Organization" as const) : ("Person" as const),
    name: a.name,
    url: absolute(a.path ?? `/team/${a.slug}`),
    jobTitle: a.isTeam ? undefined : clean(a.jobTitle),
    image: a.photoUrl ?? undefined,
    sameAs: httpsOnly(a.sameAs),
    description: clean(a.description),
  };
}

/* ---- builders ----------------------------------------------------------- */

export function organizationJsonLd() {
  return validateJsonLd("Organization", {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORG_ID,
    name: site.name,
    url: absolute("/"),
    logo: { "@type": "ImageObject", url: LOGO_URL },
    description: site.description,
  });
}

/** /about and /contact: pages about the organisation itself. */
export function webPageJsonLd(
  type: "AboutPage" | "ContactPage",
  input: { name: string; description: string; path: string; modifiedAt?: string },
) {
  const url = absolute(input.path);
  return validateJsonLd(type, {
    "@context": "https://schema.org",
    "@type": type,
    "@id": `${url}#webpage`,
    url,
    name: input.name,
    description: input.description,
    inLanguage: "en-IN",
    isPartOf: { "@id": `${siteUrl}/#website` },
    about: { "@id": ORG_ID },
    dateModified: input.modifiedAt,
  });
}

export function websiteJsonLd() {
  return validateJsonLd("WebSite", {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name: site.name,
    url: absolute("/"),
    inLanguage: "en-IN",
    publisher: { "@id": ORG_ID },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${siteUrl}/search?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  });
}

export interface PlaceInput {
  name: string;
  altNames?: string[];
  description?: string | null;
  path: string;
  imageUrl?: string | null;
  lat: number | null;
  lng: number | null;
  sameAs?: string[];
  containedIn?: { name: string; path: string } | null;
}

export function touristDestinationJsonLd(input: PlaceInput & { attractions?: Array<{ name: string; path: string }> }) {
  return validateJsonLd("TouristDestination", {
    "@context": "https://schema.org",
    "@type": "TouristDestination",
    name: input.name,
    alternateName: cleanList(input.altNames),
    description: clean(input.description),
    url: absolute(input.path),
    image: input.imageUrl ?? undefined,
    geo: geoOf(input.lat, input.lng),
    containedInPlace: input.containedIn
      ? { "@type": "Place", name: input.containedIn.name, url: absolute(input.containedIn.path) }
      : undefined,
    sameAs: httpsOnly(input.sameAs),
    includesAttraction: input.attractions?.length
      ? input.attractions.map((a) => ({ "@type": "TouristAttraction", name: a.name, url: absolute(a.path) }))
      : undefined,
  });
}

/**
 * AggregateRating policy (Google review snippet guidelines):
 * - Only on TouristAttraction pages (attractions and activities): these are
 *   third-party places reviewed by travellers, so the rating is not
 *   "self-serving".
 * - NEVER on Organization, WebSite or anything describing Andaman Chalo
 *   itself: Google treats ratings a business publishes about itself as
 *   self-serving and ineligible, and showing them risks a manual action.
 * - Only from our own moderated reviews (rating_aggregates), only when at
 *   least one review exists, and only when those reviews are visible on the
 *   same page (Phase 5 renders them).
 */
export function aggregateRatingFor(summary: { count: number; average: number | null } | null) {
  if (!summary || summary.count < 1 || summary.average == null) return undefined;
  return {
    "@type": "AggregateRating" as const,
    ratingValue: Math.round(summary.average * 10) / 10,
    reviewCount: summary.count,
    bestRating: 5 as const,
    worstRating: 1 as const,
  };
}

/** A traveller's review as schema.org Review (only alongside the visible review). */
export interface ReviewInput {
  title: string;
  body: string;
  rating: number;
  publishedAt: string | null;
  authorName: string;
  authorPath?: string | null;
}

const reviewOf = (r: ReviewInput) => ({
  "@type": "Review" as const,
  name: r.title,
  reviewBody: r.body,
  datePublished: r.publishedAt ?? undefined,
  author: { "@type": "Person" as const, name: r.authorName, url: r.authorPath ? absolute(r.authorPath) : undefined },
  reviewRating: { "@type": "Rating" as const, ratingValue: r.rating, bestRating: 5 as const, worstRating: 1 as const },
});

export function touristAttractionJsonLd(
  input: PlaceInput & {
    rating?: { count: number; average: number | null } | null;
    /** Reviews shown on the page (Google requires marked-up reviews to be visible). */
    reviews?: ReviewInput[];
  },
) {
  const aggregate = aggregateRatingFor(input.rating ?? null);
  return validateJsonLd("TouristAttraction", {
    "@context": "https://schema.org",
    "@type": "TouristAttraction",
    name: input.name,
    alternateName: cleanList(input.altNames),
    description: clean(input.description),
    url: absolute(input.path),
    image: input.imageUrl ?? undefined,
    geo: geoOf(input.lat, input.lng),
    containedInPlace: input.containedIn
      ? { "@type": "TouristDestination", name: input.containedIn.name, url: absolute(input.containedIn.path) }
      : undefined,
    sameAs: httpsOnly(input.sameAs),
    aggregateRating: aggregate,
    // Individual reviews only go with an aggregate (same policy: third-party places only).
    review: aggregate && input.reviews?.length ? input.reviews.slice(0, 10).map(reviewOf) : undefined,
  });
}

export function touristTripJsonLd(input: {
  name: string;
  description?: string | null;
  path: string;
  touristTypes?: string[];
  stops: Array<{ name: string; path?: string }>;
}) {
  if (input.stops.length === 0) return null;
  return validateJsonLd("TouristTrip", {
    "@context": "https://schema.org",
    "@type": "TouristTrip",
    name: input.name,
    description: clean(input.description),
    url: absolute(input.path),
    touristType: input.touristTypes?.length ? input.touristTypes : undefined,
    itinerary: {
      "@type": "ItemList",
      numberOfItems: input.stops.length,
      itemListElement: input.stops.map((s, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: { "@type": "TouristAttraction", name: s.name, url: s.path ? absolute(s.path) : undefined },
      })),
    },
  });
}

/** Only fully verified answers are marked up (and shown in production). */
export function faqPageJsonLd(faqs: Array<{ question: string; answer: string }>) {
  const usable = faqs.filter((f) => !hasTodo(f.question) && !hasTodo(f.answer));
  if (usable.length === 0) return null;
  return validateJsonLd("FAQPage", {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: usable.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  });
}

export function breadcrumbJsonLd(items: Array<{ name: string; href: string }>) {
  if (items.length === 0) return null;
  return validateJsonLd("BreadcrumbList", {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absolute(item.href),
    })),
  });
}

export function articleJsonLd(input: {
  headline: string;
  description?: string | null;
  path: string;
  imageUrl?: string | null;
  publishedAt?: string | null;
  modifiedAt: string;
  author: AgentInput | null;
}) {
  return validateJsonLd("Article", {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.headline.length > 110 ? `${input.headline.slice(0, 109)}…` : input.headline,
    description: clean(input.description),
    image: input.imageUrl ?? undefined,
    datePublished: input.publishedAt ?? undefined,
    dateModified: input.modifiedAt,
    // Without a byline the publisher is the author.
    author: input.author ? agentOf(input.author) : { "@type": "Organization", name: site.name, url: absolute("/") },
    publisher: publisherRef,
    mainEntityOfPage: absolute(input.path),
    inLanguage: "en-IN",
  });
}

export function profilePageJsonLd(input: AgentInput & { modifiedAt?: string | null }) {
  return validateJsonLd("ProfilePage", {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: absolute(input.path ?? `/team/${input.slug}`),
    dateModified: input.modifiedAt ?? undefined,
    mainEntity: agentOf(input),
  });
}
