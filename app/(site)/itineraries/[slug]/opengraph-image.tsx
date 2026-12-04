import { routeParams } from "@/lib/data/route-params";
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";
import { itineraryCard } from "@/lib/seo/og-cards";

/** Share image with this page's title; built for the same params as the page. */
export const alt = "Andaman Chalo sample itinerary";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams() {
  return routeParams.itinerary();
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  return ogImage(await itineraryCard(params));
}
