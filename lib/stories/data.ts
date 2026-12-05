import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { parseRichDoc, readingMinutes, richTextToPlain, type RichDoc } from "@/lib/content/rich-text";
import { getContentIndex } from "@/lib/data/content-index";
import type { ContentIndex } from "@/lib/data/index-types";
import { mediaUrl } from "@/lib/data/media";
import { CONTENT_TAG, entityTag, STORIES_TAG } from "@/lib/data/tags";
import type { PhotoView } from "@/lib/reviews/types";
import { getStaticSupabase } from "@/lib/supabase/static";

/*
 * Published traveller stories for public pages: the cookie-less client (row
 * level security shows only approved stories), cached under STORIES_TAG and
 * the story's own tag. Moderation decisions refresh both.
 */

export interface StoryPlace {
  id: string;
  name: string;
  url: string;
}

export interface StoryCardView {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  cover: PhotoView | null;
  author: { username: string; displayName: string } | null;
  publishedAt: string | null;
  places: StoryPlace[];
  minutes: number;
}

export interface StoryView extends StoryCardView {
  userId: string;
  body: RichDoc | null;
  photos: PhotoView[];
  pois: StoryPlace[];
  tripStart: string | null;
  tripEnd: string | null;
  /** The author linked one of their trips (shown only while it's shared: getStoryTrip). */
  hasTrip: boolean;
  editedAt: string | null;
  updatedAt: string;
  seoTitle: string | null;
  seoDescription: string | null;
  authorBio: string | null;
}

const MEDIA = "id, bucket, path, alt_text, caption, width, height, blur_data_url, visibility";

const STORY_COLUMNS = `id, user_id, slug, title, excerpt, body, trip_start, trip_end, trip_id, published_at, edited_at,
  updated_at, seo_title, seo_description,
  author:profiles!stories_author_fkey(username, display_name, bio),
  cover:media!stories_cover_media_id_fkey(${MEDIA}),
  photos:media_attachments(position, role, media:media(${MEDIA})),
  places:story_destinations(destination_id),
  pois:story_pois(poi_id)`;

const CARD_COLUMNS = `id, slug, title, excerpt, body, published_at,
  author:profiles!stories_author_fkey(username, display_name),
  cover:media!stories_cover_media_id_fkey(${MEDIA}),
  places:story_destinations(destination_id)`;

interface MediaRow {
  id: string;
  bucket: string;
  path: string;
  alt_text: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  blur_data_url: string | null;
  visibility: string;
}

interface CardRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  body: unknown;
  published_at: string | null;
  author: { username: string; display_name: string; bio?: string | null } | null;
  cover: MediaRow | null;
  places: { destination_id: string }[];
}

interface StoryRow extends CardRow {
  user_id: string;
  trip_start: string | null;
  trip_end: string | null;
  trip_id: string | null;
  edited_at: string | null;
  updated_at: string;
  seo_title: string | null;
  seo_description: string | null;
  photos: { position: number; role: string; media: MediaRow | null }[];
  pois: { poi_id: string }[];
}

export function photoView(m: MediaRow | null): PhotoView | null {
  if (!m || m.visibility !== "public") return null;
  return {
    id: m.id,
    url: mediaUrl(m.bucket, m.path),
    alt: m.alt_text,
    caption: m.caption,
    width: m.width,
    height: m.height,
    blurDataUrl: m.blur_data_url,
  };
}

function placesOf(index: ContentIndex, ids: string[]): StoryPlace[] {
  return ids.flatMap((id) => {
    const d = index.destinations.find((x) => x.id === id);
    return d ? [{ id: d.id, name: d.name, url: d.url }] : [];
  });
}

function poisOf(index: ContentIndex, ids: string[]): StoryPlace[] {
  return ids.flatMap((id) => {
    const p = index.pois.find((x) => x.id === id);
    return p ? [{ id: p.id, name: p.name, url: p.url }] : [];
  });
}

function toCard(row: CardRow, index: ContentIndex): StoryCardView {
  const doc = parseRichDoc(row.body);
  const plain = richTextToPlain(doc);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt ?? (plain ? `${plain.slice(0, 180).trim()}${plain.length > 180 ? "…" : ""}` : null),
    cover: photoView(row.cover),
    author: row.author ? { username: row.author.username, displayName: row.author.display_name } : null,
    publishedAt: row.published_at,
    places: placesOf(index, row.places.map((p) => p.destination_id)),
    minutes: readingMinutes(plain),
  };
}

/** Newest published stories (the /stories list and the sitemap). */
export async function getPublishedStories(limit = 60): Promise<StoryCardView[]> {
  "use cache";
  cacheTag(CONTENT_TAG, STORIES_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return [];
  const [{ data, error }, index] = await Promise.all([
    supabase
      .from("stories")
      .select(CARD_COLUMNS)
      .eq("status", "approved")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(limit),
    getContentIndex(),
  ]);
  if (error) throw new Error(`stories: ${error.message}`);
  return (data as unknown as CardRow[]).map((r) => toCard(r, index));
}

/** Slugs (and last change) of every published story, for static params and the sitemap. */
export async function getStorySlugs(): Promise<{ slug: string; updatedAt: string }[]> {
  "use cache";
  cacheTag(CONTENT_TAG, STORIES_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("stories")
    .select("slug, updated_at")
    .eq("status", "approved")
    .order("published_at", { ascending: false })
    .limit(5000);
  if (error) throw new Error(`story slugs: ${error.message}`);
  return (data ?? []).map((r) => ({ slug: r.slug, updatedAt: r.updated_at }));
}

export async function getStoryBySlug(slug: string): Promise<StoryView | null> {
  "use cache";
  cacheTag(CONTENT_TAG, STORIES_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return null;
  const [{ data, error }, index] = await Promise.all([
    supabase.from("stories").select(STORY_COLUMNS).eq("slug", slug).eq("status", "approved").maybeSingle(),
    getContentIndex(),
  ]);
  if (error) throw new Error(`story ${slug}: ${error.message}`);
  if (!data) return null;
  const row = data as unknown as StoryRow;
  cacheTag(entityTag("story", row.id), entityTag("traveller", row.user_id));

  return {
    ...toCard(row, index),
    userId: row.user_id,
    body: parseRichDoc(row.body),
    photos: row.photos
      .filter((p) => p.role === "gallery")
      .sort((a, b) => a.position - b.position)
      .flatMap((p) => {
        const v = photoView(p.media);
        return v ? [v] : [];
      }),
    pois: poisOf(index, row.pois.map((p) => p.poi_id)),
    tripStart: row.trip_start,
    tripEnd: row.trip_end,
    hasTrip: Boolean(row.trip_id),
    editedAt: row.edited_at,
    updatedAt: row.updated_at,
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
    authorBio: row.author?.bio ?? null,
  };
}

/** The shared itinerary behind a story, if its author keeps it shared. */
export async function getStoryTrip(storyId: string): Promise<{ shareId: string; title: string; days: number | null } | null> {
  "use cache";
  cacheTag(CONTENT_TAG, entityTag("story", storyId));
  cacheLife("hours");
  const supabase = getStaticSupabase();
  if (!supabase) return null;
  const { data } = await supabase.rpc("get_story_trip", { p_story_id: storyId });
  const trip = data?.[0];
  return trip ? { shareId: trip.share_id, title: trip.title, days: trip.days } : null;
}

/**
 * Stories that visited a place: linked to the place itself or to one of its
 * attractions and activities ("Real traveller stories from Havelock").
 */
export async function getStoriesForPlace(placeId: string, limit = 3): Promise<StoryCardView[]> {
  "use cache";
  cacheTag(CONTENT_TAG, STORIES_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return [];
  const index = await getContentIndex();
  const poiIds = index.pois.filter((p) => p.destinationId === placeId).map((p) => p.id);
  const [byPlace, byPoi] = await Promise.all([
    supabase.from("story_destinations").select("story_id").eq("destination_id", placeId).limit(200),
    poiIds.length
      ? supabase.from("story_pois").select("story_id").in("poi_id", poiIds).limit(200)
      : Promise.resolve({ data: [] as { story_id: string }[], error: null }),
  ]);
  const ids = [...new Set([...(byPlace.data ?? []), ...(byPoi.data ?? [])].map((r) => r.story_id))];
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from("stories")
    .select(CARD_COLUMNS)
    .eq("status", "approved")
    .in("id", ids.slice(0, 200))
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) throw new Error(`stories for ${placeId}: ${error.message}`);
  return (data as unknown as CardRow[]).map((r) => toCard(r, index));
}

export { toCard as storyCardFromRow, CARD_COLUMNS as STORY_CARD_COLUMNS };
export type { CardRow as StoryCardRow };
