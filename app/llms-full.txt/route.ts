import { cacheLife, cacheTag } from "next/cache";
import { getContentIndex } from "@/lib/data/content-index";
import type { IndexEntry } from "@/lib/data/index-types";
import { getDestinationPage, getGuidePage, getItineraryPage, getPoiPage, type EditorialPage } from "@/lib/data/pages";
import { CONTENT_INDEX_TAG, CONTENT_TAG } from "@/lib/data/tags";
import { siteUrl } from "@/lib/env";
import { llmsFullTxt, llmsSections, toLlmsPage, type LlmsPage } from "@/lib/seo/llms";

/**
 * /llms-full.txt: the verified text of every indexable page, in the same
 * order as /llms.txt. Each page comes from its cached loader, so this adds no
 * queries beyond what the pages themselves use. Refreshed on publish.
 */
async function body(): Promise<string> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const s = llmsSections(await getContentIndex());
  const load = async <E extends IndexEntry>(entries: E[], get: (id: string) => Promise<EditorialPage | null>) =>
    (await Promise.all(entries.map(async (e) => ((p) => (p ? toLlmsPage(e, p) : null))(await get(e.id))))).filter(
      (p): p is LlmsPage => p !== null,
    );
  const pages = [
    ...(await load(s.destinations, getDestinationPage)),
    ...(await load([...s.attractions, ...s.activities], getPoiPage)),
    ...(await load(s.guides, getGuidePage)),
    ...(await load(s.itineraries, getItineraryPage)),
  ];
  return llmsFullTxt(pages, siteUrl);
}

export async function GET() {
  return new Response(await body(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
