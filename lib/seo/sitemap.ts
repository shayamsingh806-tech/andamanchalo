/**
 * Split XML sitemaps built from the content index (spec §5).
 *
 * /sitemap.xml is a sitemap index pointing at one file per content type under
 * /sitemaps/{file}.xml. Every <lastmod> is the real time the page (or one of
 * its blocks or FAQs) last changed, never "now": a lastmod that moves on every
 * build teaches search engines to ignore it. noindex pages are left out.
 *
 * Pure functions (no I/O) so they can be unit-tested; the route handlers wrap
 * them in cached helpers.
 */
import type { ContentIndex, IndexDestination } from "@/lib/data/index-types";
import { routes } from "@/lib/routes";
import { TRUST_PAGES } from "@/lib/trust/pages";

/** One file per content type; a file with no URLs is left out of the index. */
export const SITEMAP_FILES = ["pages", "destinations", "things-to-do", "attractions", "guides", "itineraries", "stories"] as const;
export type SitemapFile = (typeof SITEMAP_FILES)[number];

export const isSitemapFile = (value: string): value is SitemapFile =>
  (SITEMAP_FILES as readonly string[]).includes(value);

/** "/sitemaps/guides.xml" */
export const sitemapPath = (file: SitemapFile) => `/sitemaps/${file}.xml`;

export interface SitemapUrl {
  /** Site-relative path; made absolute when rendered. */
  path: string;
  /** ISO timestamp of the last real change, when known. */
  lastModified?: string;
}

/** Latest of a list of ISO timestamps (undefined for an empty list). */
export function latest(dates: Array<string | undefined>): string | undefined {
  let best: string | undefined;
  let bestTime = -Infinity;
  for (const d of dates) {
    const t = d ? Date.parse(d) : NaN;
    if (!Number.isNaN(t) && t > bestTime) {
      best = d;
      bestTime = t;
    }
  }
  return best;
}

const indexable = <T extends { noindex: boolean }>(list: T[]) => list.filter((e) => !e.noindex);

/** Traveller content that isn't in the content index: published stories. */
export interface UgcSitemapData {
  stories: Array<{ slug: string; updatedAt: string }>;
}
const NO_UGC: UgcSitemapData = { stories: [] };

/** Places with their own things-to-do page: at least one indexable attraction or activity. */
function thingsToDoPlaces(index: ContentIndex): Array<{ place: IndexDestination; lastModified?: string }> {
  return indexable(index.destinations)
    .filter((d) => d.kind === "place")
    .map((place) => {
      const pois = indexable(index.pois).filter((p) => p.destinationId === place.id);
      return { place, pois, lastModified: latest(pois.map((p) => p.lastModified)) };
    })
    .filter((x) => x.pois.length > 0)
    .map(({ place, lastModified }) => ({ place, lastModified }));
}

/** The URLs in one sitemap file, in a stable order. */
export function sitemapUrls(index: ContentIndex, file: SitemapFile, ugc: UgcSitemapData = NO_UGC): SitemapUrl[] {
  const destinations = indexable(index.destinations);
  const pois = indexable(index.pois);
  const guides = indexable(index.guides);
  const itineraries = indexable(index.itineraries);

  switch (file) {
    case "pages": {
      const everything = [...destinations, ...pois, ...guides, ...itineraries].map((e) => e.lastModified);
      return [
        { path: routes.home, lastModified: latest(everything) },
        // Countries link to the destinations index, so it changes with them.
        { path: routes.destinations, lastModified: latest(destinations.map((d) => d.lastModified)) },
        { path: routes.guides, lastModified: latest(guides.map((g) => g.lastModified)) },
        { path: routes.itineraries, lastModified: latest(itineraries.map((i) => i.lastModified)) },
        { path: routes.reviews },
        // Trust and legal pages: their wording's date is kept in lib/trust/pages.ts.
        ...Object.values(TRUST_PAGES).map((p) => ({ path: p.path, lastModified: p.updated })),
        ...index.authors.map((a) => ({ path: a.url, lastModified: a.lastModified })),
      ];
    }
    case "destinations":
      // Country entries share the destinations index URL (listed under "pages").
      return destinations
        .filter((d) => d.kind !== "country")
        .map((d) => ({ path: d.url, lastModified: d.lastModified }));
    case "things-to-do":
      return [
        ...thingsToDoPlaces(index).map(({ place, lastModified }) => ({
          path: routes.thingsToDo(place.slug),
          lastModified,
        })),
        ...pois.filter((p) => p.kind === "activity").map((p) => ({ path: p.url, lastModified: p.lastModified })),
      ];
    case "attractions":
      return pois.filter((p) => p.kind === "attraction").map((p) => ({ path: p.url, lastModified: p.lastModified }));
    case "guides":
      return guides.map((g) => ({ path: g.url, lastModified: g.lastModified }));
    case "itineraries":
      return itineraries.map((i) => ({ path: i.url, lastModified: i.lastModified }));
    case "stories":
      if (ugc.stories.length === 0) return [];
      return [
        { path: routes.stories, lastModified: latest(ugc.stories.map((s) => s.updatedAt)) },
        ...ugc.stories.map((s) => ({ path: routes.story(s.slug), lastModified: s.updatedAt })),
      ];
  }
}

/** Index entries for the files that have at least one URL. */
export function sitemapIndexEntries(index: ContentIndex, ugc: UgcSitemapData = NO_UGC): SitemapUrl[] {
  return SITEMAP_FILES.flatMap((file) => {
    const urls = sitemapUrls(index, file, ugc);
    if (urls.length === 0) return [];
    return [{ path: sitemapPath(file), lastModified: latest(urls.map((u) => u.lastModified)) }];
  });
}

const escapeXml = (s: string) =>
  s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

const absolute = (origin: string, path: string) => `${origin.replace(/\/+$/, "")}${path}`;

function entryXml(tag: "url" | "sitemap", origin: string, u: SitemapUrl): string {
  const lastmod = u.lastModified ? `<lastmod>${new Date(u.lastModified).toISOString()}</lastmod>` : "";
  return `<${tag}><loc>${escapeXml(absolute(origin, u.path))}</loc>${lastmod}</${tag}>`;
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>';
const NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

export const urlsetXml = (origin: string, urls: SitemapUrl[]) =>
  `${XML_HEAD}\n<urlset ${NS}>\n${urls.map((u) => entryXml("url", origin, u)).join("\n")}\n</urlset>\n`;

export const sitemapIndexXml = (origin: string, files: SitemapUrl[]) =>
  `${XML_HEAD}\n<sitemapindex ${NS}>\n${files.map((f) => entryXml("sitemap", origin, f)).join("\n")}\n</sitemapindex>\n`;
