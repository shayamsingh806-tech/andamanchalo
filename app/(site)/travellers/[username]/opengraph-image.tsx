import { staticParams } from "@/lib/data/lookup";
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";
import { travellerCard } from "@/lib/seo/og-cards";

/** Share image with the traveller's name; rendered on demand like the page. */
export const alt = "Andaman Chalo traveller profile";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams() {
  return staticParams<{ username: string }>([], ["username"]);
}

export default async function Image({ params }: { params: Promise<{ username: string }> }) {
  return ogImage(await travellerCard(params));
}
