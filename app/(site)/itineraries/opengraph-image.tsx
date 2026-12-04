import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";

/** Share image for the itineraries index. */
export const alt = "Andaman Chalo itineraries";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({ eyebrow: "Plan your trip", title: "Andaman itineraries" });
}
