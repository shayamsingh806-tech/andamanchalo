import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { publicText } from "@/lib/content/todo";
import { getContentIndex } from "@/lib/data/content-index";
import type { IndexImage } from "@/lib/data/index-types";
import { findActivity, findAttraction, findDestination, findPlace } from "@/lib/data/lookup";
import { CONTENT_INDEX_TAG, CONTENT_TAG } from "@/lib/data/tags";
import { getTravellerProfile } from "@/lib/reviews/traveller";
import { getStoryBySlug } from "@/lib/stories/data";
import type { OgCard } from "./og";
import { ogPhoto } from "./og-photo";

/**
 * Share-image text for each dynamic route, looked up in the cached content
 * index. Each takes the route's params promise and awaits it inside the cache
 * (the Cache Components pattern for route handlers), so the images are
 * prerendered with their pages and refreshed on publish.
 *
 * null means "no such entry" or "no verified title"; the default card is used.
 */

async function card(eyebrow: string, title: string | null | undefined, image?: IndexImage | null): Promise<OgCard | null> {
  const text = publicText(title);
  return text ? { eyebrow, title: text, photo: await ogPhoto(image?.url) } : null;
}

export async function destinationCard(
  params: Promise<{ country: string; region: string; place?: string }>,
): Promise<OgCard | null> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const { country, region, place } = await params;
  const path = place ? [country, region, place] : [country, region];
  const entry = findDestination(await getContentIndex(), path);
  return entry ? card("Destination guide", entry.label, entry.shareImage) : null;
}

export async function thingsToDoCard(params: Promise<{ place: string }>): Promise<OgCard | null> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const place = findPlace(await getContentIndex(), (await params).place);
  return place ? card("Attractions and activities", `Things to do in ${place.name}`) : null;
}

export async function activityCard(params: Promise<{ place: string; activity: string }>): Promise<OgCard | null> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const { place, activity } = await params;
  const index = await getContentIndex();
  const entry = findActivity(index, place, activity);
  const where = findPlace(index, place);
  return entry ? card(where ? `Things to do in ${where.name}` : "Things to do", entry.label, entry.shareImage) : null;
}

export async function attractionCard(params: Promise<{ slug: string }>): Promise<OgCard | null> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const index = await getContentIndex();
  const entry = findAttraction(index, (await params).slug);
  if (!entry) return null;
  const where = index.destinations.find((d) => d.id === entry.destinationId);
  return card(where ? `Attraction in ${where.name}` : "Attraction", entry.label, entry.shareImage);
}

export async function guideCard(params: Promise<{ slug: string }>): Promise<OgCard | null> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const { slug } = await params;
  const entry = (await getContentIndex()).guides.find((g) => g.slug === slug);
  return entry ? card("Travel guide", entry.title, entry.shareImage) : null;
}

export async function itineraryCard(params: Promise<{ slug: string }>): Promise<OgCard | null> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const { slug } = await params;
  const entry = (await getContentIndex()).itineraries.find((i) => i.slug === slug);
  return entry ? card("Sample itinerary", entry.title, entry.shareImage) : null;
}

export async function authorCard(params: Promise<{ author: string }>): Promise<OgCard | null> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const { author } = await params;
  const entry = (await getContentIndex()).authors.find((a) => a.slug === author);
  return entry ? card("Andaman Chalo team", entry.name) : null;
}

/** Published stories only (getStoryBySlug reads approved rows, cached under the story tags). */
export async function storyCard(params: Promise<{ slug: string }>): Promise<OgCard | null> {
  "use cache";
  cacheLife("days");
  const story = await getStoryBySlug((await params).slug);
  return story ? card("Traveller story", story.title) : null;
}

export async function travellerCard(params: Promise<{ username: string }>): Promise<OgCard | null> {
  "use cache";
  cacheLife("days");
  const profile = await getTravellerProfile((await params).username);
  return profile ? card("Andaman Chalo traveller", profile.displayName) : null;
}
