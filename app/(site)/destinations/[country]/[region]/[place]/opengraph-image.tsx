import { routeParams } from "@/lib/data/route-params";
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";
import { destinationCard } from "@/lib/seo/og-cards";

/** Share image with this page's title; built for the same params as the page. */
export const alt = "Andaman Chalo destination guide";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams() {
  return routeParams.place();
}

export default async function Image({ params }: { params: Promise<{ country: string; region: string; place: string }> }) {
  return ogImage(await destinationCard(params));
}
