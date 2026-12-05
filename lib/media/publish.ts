import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import type { Database } from "@/lib/supabase/database.types";

/*
 * Publishing traveller photos. Uploads land in the private `ugc-pending`
 * bucket (only the uploader and moderators can read them). When a moderator
 * approves the review or story, each photo is re-encoded here and copied to
 * the public `ugc-public` bucket:
 *
 * - sharp drops all metadata (EXIF, GPS, camera serials) unless asked to keep
 *   it, so the public copy carries no location data even if the browser-side
 *   compression was skipped;
 * - the EXIF orientation is applied first, so photos stay upright;
 * - the long edge is capped at 2048 px and the result is WebP.
 *
 * Needs the service-role client: `ugc-public` is writable by nothing else.
 */

const MAX_EDGE = 2048;

export interface PublishResult {
  published: number;
  failed: number;
}

type Admin = SupabaseClient<Database>;

/** Re-encode an uploaded photo: upright, metadata stripped, WebP, plus a tiny blur placeholder. */
export async function reencodePhoto(input: Buffer): Promise<{ data: Buffer; width: number; height: number; blur: string }> {
  const image = sharp(input, { failOn: "error", limitInputPixels: 80_000_000 }).rotate();
  const { data, info } = await image
    .clone()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });
  const tiny = await image.clone().resize(16, 16, { fit: "inside" }).webp({ quality: 40 }).toBuffer();
  return { data, width: info.width, height: info.height, blur: `data:image/webp;base64,${tiny.toString("base64")}` };
}

/**
 * Publish the given media rows (photos of one approved review or story).
 * Rows already public are skipped. `credit` is the contributor's display name.
 */
export async function publishUgcPhotos(admin: Admin, mediaIds: string[], credit: string): Promise<PublishResult> {
  const result: PublishResult = { published: 0, failed: 0 };
  if (!mediaIds.length) return result;

  const { data: rows, error } = await admin
    .from("media")
    .select("id, bucket, path, origin")
    .in("id", mediaIds)
    .eq("bucket", "ugc-pending");
  if (error) {
    console.error("publish photos: media lookup failed", error.message);
    return { published: 0, failed: mediaIds.length };
  }

  for (const row of rows ?? []) {
    try {
      const { data: blob, error: downloadError } = await admin.storage.from("ugc-pending").download(row.path);
      if (downloadError || !blob) throw new Error(downloadError?.message ?? "empty download");
      const photo = await reencodePhoto(Buffer.from(await blob.arrayBuffer()));
      const path = `${row.origin}/${row.id}.webp`;
      const { error: uploadError } = await admin.storage
        .from("ugc-public")
        .upload(path, photo.data, { contentType: "image/webp", upsert: true, cacheControl: "31536000" });
      if (uploadError) throw new Error(uploadError.message);
      const { error: updateError } = await admin
        .from("media")
        .update({
          bucket: "ugc-public",
          path,
          visibility: "public",
          width: photo.width,
          height: photo.height,
          blur_data_url: photo.blur.length <= 4000 ? photo.blur : null,
          credit: credit.slice(0, 200),
        })
        .eq("id", row.id);
      if (updateError) throw new Error(updateError.message);
      // The private original (which may still carry EXIF) is no longer needed.
      await admin.storage.from("ugc-pending").remove([row.path]);
      result.published += 1;
    } catch (e) {
      console.error(`publish photo ${row.id} failed:`, e instanceof Error ? e.message : e);
      result.failed += 1;
    }
  }
  return result;
}
