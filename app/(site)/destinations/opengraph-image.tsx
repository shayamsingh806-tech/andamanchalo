import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";

/** Share image for the destinations index. */
export const alt = "Andaman Chalo destinations";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({ eyebrow: "Plan your trip", title: "Destinations in the Andaman Islands" });
}
