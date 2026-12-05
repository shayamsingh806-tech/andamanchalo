import type { Metadata } from "next";
import { PoiArticle, poiHeadline } from "@/components/content/poi-article";
import { getContentIndex } from "@/lib/data/content-index";
import { findActivity, findPlace, redirectOrNotFound } from "@/lib/data/lookup";
import { routeParams } from "@/lib/data/route-params";
import { getPoiPage, getRatingSummary } from "@/lib/data/pages";
import { routes } from "@/lib/routes";
import { NOT_FOUND_METADATA, pageMetadata, pickDescription } from "@/lib/seo/metadata";

/** A single activity in a place: /things-to-do/[place]/[activity]. */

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

type Params = { place: string; activity: string };

export async function generateStaticParams(): Promise<Params[]> {
  return routeParams.activity();
}

async function load(params: Promise<Params>) {
  const { place: placeSlug, activity } = await params;
  const index = await getContentIndex();
  const entry = findActivity(index, placeSlug, activity);
  const place = findPlace(index, placeSlug);
  const path = routes.activity(placeSlug, activity);
  if (!entry || !place) return { index, path, entry: null, place: null, page: null };
  return { index, path, entry, place, page: await getPoiPage(entry.id) };
}

export async function generateMetadata({ params }: PageProps<"/things-to-do/[place]/[activity]">): Promise<Metadata> {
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

export default async function ActivityPage({ params }: PageProps<"/things-to-do/[place]/[activity]">) {
  const { index, path, entry, place, page } = await load(params);
  if (!entry || !place || !page) return redirectOrNotFound(path);
  const rating = await getRatingSummary("poi", entry.id);
  return <PoiArticle index={index} entry={entry} place={place} page={page} rating={rating} />;
}
