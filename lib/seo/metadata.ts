/**
 * Page metadata from DB fields with manual override (spec §5):
 * unique <title> of at most 60 characters, meta description of at most 155,
 * canonical URL, hreflang-ready alternates and noindex. Placeholder text
 * (TODO-VERIFY) never reaches meta tags.
 */
import type { Metadata } from "next";
import { publicText } from "@/lib/content/todo";
import { site } from "@/lib/site";

export const TITLE_MAX = 60;

/**
 * Metadata for a 404. Routes that call notFound() return this from
 * generateMetadata for unknown slugs, so the tab title matches the 404 page
 * (app/not-found.tsx) instead of falling back to the site default.
 */
export const NOT_FOUND_METADATA: Metadata = { title: "Page not found", robots: { index: false } };
export const DESCRIPTION_MAX = 155;
const BRAND_SUFFIX = ` | ${site.name}`;

/** Cut at a word boundary and add an ellipsis when longer than max. */
export function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}

/**
 * The full <title>: "{title} | Andaman Chalo" when that fits in 60
 * characters, otherwise the title alone (shortened if it must be).
 */
export function fullTitle(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim();
  if (clean.length + BRAND_SUFFIX.length <= TITLE_MAX) return `${clean}${BRAND_SUFFIX}`;
  return truncate(clean, TITLE_MAX);
}

/** First usable description: override, then verified summary/answer text. */
export function pickDescription(...candidates: Array<string | null | undefined>): string {
  for (const c of candidates) {
    const text = publicText(c);
    if (text) return truncate(text, DESCRIPTION_MAX);
  }
  return truncate(site.description, DESCRIPTION_MAX);
}

export interface PageMetaInput {
  /** Generated title (without brand); seoTitle overrides it verbatim. */
  title: string;
  seoTitle?: string | null;
  description: string;
  /** Path of this page; canonicalPath overrides it. */
  path: string;
  canonicalPath?: string | null;
  noindex?: boolean;
  type?: "website" | "article";
  publishedAt?: string | null;
  modifiedAt?: string | null;
}

export function pageMetadata(input: PageMetaInput): Metadata {
  const title = input.seoTitle ? input.seoTitle.trim() : fullTitle(input.title);
  const canonical = input.canonicalPath ?? input.path;
  return {
    // absolute: the root layout's "%s | brand" template must not be applied twice.
    title: { absolute: title },
    description: input.description,
    alternates: {
      canonical,
      // English only for now; the map is ready for more locales (spec §5).
      languages: { "en-IN": canonical, "x-default": canonical },
    },
    robots: input.noindex ? { index: false, follow: true } : undefined,
    openGraph: {
      type: input.type ?? "website",
      url: canonical,
      title,
      description: input.description,
      siteName: site.name,
      locale: "en_IN",
      ...(input.type === "article"
        ? {
            publishedTime: input.publishedAt ?? undefined,
            modifiedTime: input.modifiedAt ?? undefined,
          }
        : {}),
    },
    twitter: { card: "summary_large_image", title, description: input.description },
  };
}

/** Year shown in place-page H1s: the year the content was last updated (not "now"). */
export const contentYear = (updatedAt: string) => new Date(updatedAt).getUTCFullYear();
