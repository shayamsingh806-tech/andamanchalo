import { staticParams } from "@/lib/data/lookup";
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from "@/lib/seo/og";
import { storyCard } from "@/lib/seo/og-cards";
import { getStorySlugs } from "@/lib/stories/data";

/** Share image with the story's title; built for the same params as the page. */
export const alt = "A traveller's Andaman story";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams() {
  const slugs = await getStorySlugs();
  return staticParams(
    slugs.map((s) => ({ slug: s.slug })),
    ["slug"],
  );
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  return ogImage(await storyCard(params));
}
