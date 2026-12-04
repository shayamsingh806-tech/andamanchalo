import { routeParams } from "@/lib/data/route-params";
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";
import { authorCard } from "@/lib/seo/og-cards";

/** Share image with this page's title; built for the same params as the page. */
export const alt = "Andaman Chalo team member";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams() {
  return routeParams.author();
}

export default async function Image({ params }: { params: Promise<{ author: string }> }) {
  return ogImage(await authorCard(params));
}
