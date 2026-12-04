import { cacheLife, cacheTag } from "next/cache";
import { getContentIndex } from "@/lib/data/content-index";
import { CONTENT_INDEX_TAG, CONTENT_TAG } from "@/lib/data/tags";
import { siteUrl } from "@/lib/env";
import { sitemapIndexEntries, sitemapIndexXml } from "@/lib/seo/sitemap";

/** Sitemap index: one entry per non-empty file under /sitemaps. Prerendered; refreshed on publish. */
async function sitemapIndexBody(): Promise<string> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  return sitemapIndexXml(siteUrl, sitemapIndexEntries(await getContentIndex()));
}

export async function GET() {
  return new Response(await sitemapIndexBody(), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
