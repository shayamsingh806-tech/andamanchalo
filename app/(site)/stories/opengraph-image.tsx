import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";

/** Share image for the stories index. */
export const alt = "Andaman travel stories from real travellers";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage({ eyebrow: "Traveller stories", title: "Andaman trips, told by the people who took them" });
}
