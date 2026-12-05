"use client";

import { getBrowserSupabase } from "@/lib/supabase/browser";
import { preparePhoto } from "./compress";

/*
 * Upload a traveller photo straight to the private `ugc-pending` bucket,
 * under the user's own folder (storage policies allow nothing else). The
 * server action then records it and links it to the review or story.
 */

export interface UploadedPhotoRef {
  path: string;
  width: number;
  height: number;
  /** Local preview until the page reloads. */
  previewUrl: string;
}

function randomName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function uploadUgcPhoto(file: File, userId: string): Promise<UploadedPhotoRef> {
  const supabase = getBrowserSupabase();
  if (!supabase) throw new Error("Photo uploads aren't available right now.");
  const photo = await preparePhoto(file);
  const path = `${userId}/${randomName()}.${photo.extension}`;
  const { error } = await supabase.storage.from("ugc-pending").upload(path, photo.blob, {
    contentType: photo.extension === "webp" ? "image/webp" : "image/jpeg",
    upsert: false,
  });
  if (error) throw new Error("The photo couldn't be uploaded. Please try again.");
  return { path, width: photo.width, height: photo.height, previewUrl: URL.createObjectURL(photo.blob) };
}
