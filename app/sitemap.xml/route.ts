import { cacheLife, cacheTag } from "next/cache";
import { getContentIndex } from "@/lib/data/content-index";
import { CONTENT_INDEX_TAG, CONTENT_TAG, STORIES_TAG } from "@/lib/data/tags";
import { siteUrl } from "@/lib/env";
import { sitemapIndexEntries, sitemapIndexXml } from "@/lib/seo/sitemap";
import { getStorySlugs } from "@/lib/stories/data";

/** Sitemap index: one entry per non-empty file under /sitemaps. Prerendered; refreshed on publish. */
async function sitemapIndexBody(): Promise<string> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG, STORIES_TAG);
  cacheLife("days");
  const [index, stories] = await Promise.all([getContentIndex(), getStorySlugs()]);
  return sitemapIndexXml(siteUrl, sitemapIndexEntries(index, { stories }));
}

export async function GET() {
  return new Response(await sitemapIndexBody(), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
