import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { mediaUrl } from "@/lib/data/media";
import type { Database } from "@/lib/supabase/database.types";

/*
 * Linking traveller photos to a review or story, with the signed-in user's
 * own client, so row-level security checks every step: the file must be in
 * their folder of `ugc-pending`, the media row must be theirs, and so must
 * the review or story. The database caps photos per review (6) and story (30).
 */

type UserClient = SupabaseClient<Database>;

export interface NewPhoto {
  path: string;
  caption: string | null;
  width?: number;
  height?: number;
}

export type PhotoOwner = { reviewId: string } | { storyId: string };

export interface AttachResult {
  attached: string[];
  /** Photos we could not use (missing upload, wrong folder, limit reached). */
  skipped: number;
}

/**
 * Record one uploaded photo as a private media row, after checking the file
 * really is in the user's folder. Returns the media id, or null.
 */
export async function insertUploadedMedia(
  supabase: UserClient,
  userId: string,
  origin: "review" | "story",
  photo: NewPhoto,
  altFallback: string,
): Promise<string | null> {
  if (!photo.path.startsWith(`${userId}/`)) return null;
  const { data: exists } = await supabase.storage.from("ugc-pending").exists(photo.path);
  if (!exists) return null;
  const alt = (photo.caption ?? altFallback).slice(0, 250).padEnd(5, ".");
  const { data, error } = await supabase
    .from("media")
    .insert({
      bucket: "ugc-pending",
      path: photo.path,
      alt_text: alt,
      caption: photo.caption,
      width: photo.width ?? null,
      height: photo.height ?? null,
      origin,
      visibility: "private",
      // uploaded_by defaults to auth.uid(); users can't set it (column grants).
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("photo media insert failed", error?.code, error?.message);
    return null;
  }
  return data.id;
}

/**
 * Create media rows for freshly uploaded photos and attach them, in order,
 * after `startPosition`. `altFallback` describes the photo when the traveller
 * gave no caption ("Traveller photo of Radhanagar Beach").
 */
export async function attachUploadedPhotos(
  supabase: UserClient,
  userId: string,
  owner: PhotoOwner,
  photos: NewPhoto[],
  altFallback: string,
  startPosition = 0,
  role: "review_photo" | "gallery" | "cover" = "review_photo",
): Promise<AttachResult> {
  const result: AttachResult = { attached: [], skipped: 0 };
  const origin = "reviewId" in owner ? "review" : "story";

  for (const [i, photo] of photos.entries()) {
    const mediaId = await insertUploadedMedia(supabase, userId, origin, photo, altFallback);
    if (!mediaId) {
      result.skipped += 1;
      continue;
    }
    const media = { id: mediaId };
    const { error: linkError } = await supabase.from("media_attachments").insert({
      media_id: media.id,
      review_id: "reviewId" in owner ? owner.reviewId : null,
      story_id: "storyId" in owner ? owner.storyId : null,
      role,
      position: startPosition + i,
    });
    if (linkError) {
      console.error("photo attach failed", linkError.code, linkError.message);
      await supabase.from("media").delete().eq("id", media.id);
      result.skipped += 1;
      continue;
    }
    result.attached.push(media.id);
  }
  return result;
}

/**
 * Detach photos the traveller removed while editing, and delete their private
 * uploads. Published copies are left to the moderation flow.
 */
export async function removePhotos(
  supabase: UserClient,
  owner: PhotoOwner,
  keepMediaIds: readonly string[],
  role?: string,
): Promise<void> {
  let query = supabase.from("media_attachments").select("id, media_id, media:media(id, bucket, path, visibility)");
  query = "reviewId" in owner ? query.eq("review_id", owner.reviewId) : query.eq("story_id", owner.storyId);
  if (role) query = query.eq("role", role);
  const { data } = await query;
  const drop = (data ?? []).filter((a) => !keepMediaIds.includes(a.media_id));
  if (!drop.length) return;
  await supabase.from("media_attachments").delete().in("id", drop.map((a) => a.id));
  const privateUploads = drop.flatMap((a) => (a.media && a.media.bucket === "ugc-pending" ? [a.media] : []));
  if (privateUploads.length) {
    await supabase.storage.from("ugc-pending").remove(privateUploads.map((m) => m.path));
    // RLS lets owners delete only their private media rows.
    await supabase.from("media").delete().in("id", privateUploads.map((m) => m.id));
  }
}

/** A photo as the owner sees it while editing: published or still private. */
export interface EditablePhoto {
  id: string;
  url: string;
  alt: string;
  caption: string | null;
  /** False while the photo waits for a moderator. */
  published: boolean;
}

interface OwnerMediaRow {
  id: string;
  bucket: string;
  path: string;
  alt_text: string;
  caption: string | null;
}

/**
 * URLs for the owner's own photos: public ones directly, private uploads as
 * short-lived signed URLs (storage lets owners read their own folder).
 */
export async function ownerPhotoViews(supabase: UserClient, rows: (OwnerMediaRow | null)[]): Promise<EditablePhoto[]> {
  const list = rows.filter((r): r is OwnerMediaRow => Boolean(r));
  const pending = list.filter((m) => m.bucket === "ugc-pending").map((m) => m.path);
  const signed = new Map<string, string>();
  if (pending.length) {
    const { data } = await supabase.storage.from("ugc-pending").createSignedUrls(pending, 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }
  return list.flatMap((m) => {
    const url = m.bucket === "ugc-pending" ? signed.get(m.path) : mediaUrl(m.bucket, m.path);
    return url ? [{ id: m.id, url, alt: m.alt_text, caption: m.caption, published: m.bucket !== "ugc-pending" }] : [];
  });
}
