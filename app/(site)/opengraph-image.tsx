import { DEFAULT_CARD, OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";

/**
 * Home page share image. It sits beside the page because a page that sets
 * openGraph metadata (pageMetadata does) drops images inherited from a parent
 * segment, so every content route has its own opengraph-image file.
 */
export const alt = "Andaman Chalo: plan smarter Andaman trips";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage(DEFAULT_CARD);
}
