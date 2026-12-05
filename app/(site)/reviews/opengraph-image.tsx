import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";

/** Share image for the reviews hub. */
export const alt = "Andaman Chalo traveller reviews";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({ eyebrow: "Traveller reviews", title: "What travellers say about the Andamans" });
}
