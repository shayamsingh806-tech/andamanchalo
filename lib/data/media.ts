import { publicEnv } from "@/lib/env";

/** Public URL of an image in a public Supabase Storage bucket. */
export function mediaUrl(bucket: string, path: string): string {
  const base = publicEnv.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "") ?? "";
  return `${base}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}
