import "server-only";

import { getSessionUser } from "@/lib/auth/session";
import { parseRichDoc, type RichDoc } from "@/lib/content/rich-text";
import { ownerPhotoViews, type EditablePhoto } from "@/lib/media/ugc";
import type { UgcStatus } from "@/lib/reviews/mine";
import { getServerSupabase } from "@/lib/supabase/server";

/*
 * The signed-in traveller's own stories, in any status, for the editor and
 * /account/stories. Row-level security limits the rows to theirs.
 */

export interface MyStory {
  id: string;
  slug: string;
  status: UgcStatus;
  rejectionReason: string | null;
  title: string;
  excerpt: string | null;
  body: RichDoc | null;
  cover: EditablePhoto | null;
  photos: EditablePhoto[];
  destinationIds: string[];
  poiIds: string[];
  tripStart: string | null;
  tripEnd: string | null;
  tripId: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

/** A saved trip the author may link to their story. */
export interface MyTripOption {
  id: string;
  title: string;
  shared: boolean;
}

const MEDIA = "id, bucket, path, alt_text, caption";
const COLUMNS = `id, slug, status, rejection_reason, title, excerpt, body, trip_start, trip_end, trip_id, published_at, updated_at,
  cover:media!stories_cover_media_id_fkey(${MEDIA}),
  photos:media_attachments(position, role, media:media(${MEDIA})),
  places:story_destinations(destination_id),
  pois:story_pois(poi_id)`;

type MediaRow = { id: string; bucket: string; path: string; alt_text: string; caption: string | null };
interface Row {
  id: string;
  slug: string;
  status: UgcStatus;
  rejection_reason: string | null;
  title: string;
  excerpt: string | null;
  body: unknown;
  trip_start: string | null;
  trip_end: string | null;
  trip_id: string | null;
  published_at: string | null;
  updated_at: string;
  cover: MediaRow | null;
  photos: { position: number; role: string; media: MediaRow | null }[];
  places: { destination_id: string }[];
  pois: { poi_id: string }[];
}

type Client = NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>;

async function toMine(supabase: Client, row: Row): Promise<MyStory> {
  const gallery = row.photos
    .filter((p) => p.role === "gallery")
    .sort((a, b) => a.position - b.position)
    .map((p) => p.media);
  const [cover, photos] = await Promise.all([ownerPhotoViews(supabase, [row.cover]), ownerPhotoViews(supabase, gallery)]);
  return {
    id: row.id,
    slug: row.slug,
    status: row.status,
    rejectionReason: row.rejection_reason,
    title: row.title,
    excerpt: row.excerpt,
    body: parseRichDoc(row.body),
    cover: cover[0] ?? null,
    photos,
    destinationIds: row.places.map((p) => p.destination_id),
    poiIds: row.pois.map((p) => p.poi_id),
    tripStart: row.trip_start,
    tripEnd: row.trip_end,
    tripId: row.trip_id,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
  };
}

export async function getMyStory(id: string): Promise<MyStory | null> {
  const [user, supabase] = await Promise.all([getSessionUser(), getServerSupabase()]);
  if (!user || !supabase) return null;
  const { data } = await supabase.from("stories").select(COLUMNS).eq("id", id).eq("user_id", user.id).maybeSingle();
  return data ? toMine(supabase, data as unknown as Row) : null;
}

export async function getMyStories(): Promise<MyStory[]> {
  const [user, supabase] = await Promise.all([getSessionUser(), getServerSupabase()]);
  if (!user || !supabase) return [];
  const { data, error } = await supabase
    .from("stories")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(`my stories: ${error.message}`);
  return Promise.all((data as unknown as Row[]).map((row) => toMine(supabase, row)));
}

/** Your saved trips, newest first, to link one to a story. */
export async function getMyTripOptions(): Promise<MyTripOption[]> {
  const [user, supabase] = await Promise.all([getSessionUser(), getServerSupabase()]);
  if (!user || !supabase) return [];
  const { data } = await supabase
    .from("trips")
    .select("id, title, is_shared")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(50);
  return (data ?? []).map((t) => ({ id: t.id, title: t.title, shared: t.is_shared }));
}
