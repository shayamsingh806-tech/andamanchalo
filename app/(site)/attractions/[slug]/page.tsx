import type { Metadata } from "next";
import { PoiArticle, poiHeadline } from "@/components/content/poi-article";
import { getContentIndex } from "@/lib/data/content-index";
import { findAttraction, redirectOrNotFound } from "@/lib/data/lookup";
import { routeParams } from "@/lib/data/route-params";
import { getPoiPage, getRatingSummary } from "@/lib/data/pages";
import { routes } from "@/lib/routes";
import { NOT_FOUND_METADATA, pageMetadata, pickDescription } from "@/lib/seo/metadata";

/** A single attraction (beach, museum, viewpoint…): /attractions/[slug]. */

export const ensureStatic = "navigation";
/*
 * Every part of this page depends on the URL, so there is no shared App
 * Shell worth prefetching. Reading params inside <Suspense> would satisfy
 * instant-navigation validation, but React then ships the content in a hidden
 * streamed segment and visitors without JavaScript see only the fallback.
 * The page stays fully prerendered (ensureStatic), and notFound/redirect keep
 * real 404/308 status codes.
 */
export const instant = false;

type Params = { slug: string };

export async function generateStaticParams(): Promise<Params[]> {
  return routeParams.attraction();
}

async function load(params: Promise<Params>) {
  const { slug } = await params;
  const index = await getContentIndex();
  const entry = findAttraction(index, slug);
  const place = entry && index.destinations.find((d) => d.id === entry.destinationId);
  const path = routes.attraction(slug);
  if (!entry || !place) return { index, path, entry: null, place: null, page: null };
  return { index, path, entry, place, page: await getPoiPage(entry.id) };
}

export async function generateMetadata({ params }: PageProps<"/attractions/[slug]">): Promise<Metadata> {
  const { entry, page } = await load(params);
  if (!entry || !page) return NOT_FOUND_METADATA;
  return pageMetadata({
    title: poiHeadline(entry),
    seoTitle: page.seoTitle,
    description: pickDescription(page.seoDescription, page.quickAnswer, page.summary),
    path: entry.url,
    canonicalPath: page.canonicalPath,
    noindex: page.noindex,
    modifiedAt: page.updatedAt,
  });
}

export default async function AttractionPage({ params }: PageProps<"/attractions/[slug]">) {
  const { index, path, entry, place, page } = await load(params);
  if (!entry || !place || !page) return redirectOrNotFound(path);
  const rating = await getRatingSummary("poi", entry.id);
  return <PoiArticle index={index} entry={entry} place={place} page={page} rating={rating} />;
}
