import { cacheLife, cacheTag } from "next/cache";
import { getContentIndex } from "@/lib/data/content-index";
import { CONTENT_INDEX_TAG, CONTENT_TAG, STORIES_TAG } from "@/lib/data/tags";
import { siteUrl } from "@/lib/env";
import { isSitemapFile, SITEMAP_FILES, sitemapUrls, urlsetXml } from "@/lib/seo/sitemap";
import { getStorySlugs } from "@/lib/stories/data";

/** /sitemaps/{file}.xml, one per content type (see lib/seo/sitemap.ts). */

export function generateStaticParams() {
  return SITEMAP_FILES.map((file) => ({ file: `${file}.xml` }));
}

/** XML for one file, or null for an unknown name. Prerendered; refreshed on publish. */
async function sitemapBody(param: Promise<string>): Promise<string | null> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG, STORIES_TAG);
  cacheLife("days");
  const name = (await param).replace(/\.xml$/, "");
  if (!isSitemapFile(name)) return null;
  const [index, stories] = await Promise.all([getContentIndex(), name === "stories" ? getStorySlugs() : []]);
  return urlsetXml(siteUrl, sitemapUrls(index, name, { stories }));
}

export async function GET(_request: Request, { params }: RouteContext<"/sitemaps/[file]">) {
  const body = await sitemapBody(params.then((p) => p.file));
  if (body === null) return new Response("Not found", { status: 404 });
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
