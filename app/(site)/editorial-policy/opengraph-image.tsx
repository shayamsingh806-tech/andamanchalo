import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";
import { TRUST_PAGES } from "@/lib/trust/pages";

const page = TRUST_PAGES.editorialPolicy;

/** Share image for editorial-policy. */
export const alt = page.title;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({ eyebrow: page.label, title: page.title });
}
