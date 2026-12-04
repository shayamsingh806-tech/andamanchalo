import { cacheLife, cacheTag } from "next/cache";
import { getContentIndex } from "@/lib/data/content-index";
import { CONTENT_INDEX_TAG, CONTENT_TAG } from "@/lib/data/tags";
import { siteUrl } from "@/lib/env";
import { llmsTxt } from "@/lib/seo/llms";

/** /llms.txt: key pages with one-line summaries. Prerendered; refreshed on publish. */
async function body(): Promise<string> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  return llmsTxt(await getContentIndex(), siteUrl);
}

export async function GET() {
  return new Response(await body(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
