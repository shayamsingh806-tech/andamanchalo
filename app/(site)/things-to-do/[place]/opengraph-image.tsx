import { routeParams } from "@/lib/data/route-params";
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";
import { thingsToDoCard } from "@/lib/seo/og-cards";

/** Share image with this page's title; built for the same params as the page. */
export const alt = "Things to do, from Andaman Chalo";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams() {
  return routeParams.thingsToDo();
}

export default async function Image({ params }: { params: Promise<{ place: string }> }) {
  return ogImage(await thingsToDoCard(params));
}
