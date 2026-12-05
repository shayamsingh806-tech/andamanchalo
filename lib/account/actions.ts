"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { getSessionUser, getUserRoles, STAFF_ROLES } from "@/lib/auth/session";
import { CONTENT_INDEX_TAG } from "@/lib/data/tags";
import { ugcTags } from "@/lib/moderation/effects";
import { localRateLimit } from "@/lib/rate-limit";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { DELETE_CONFIRMATION } from "./constants";

/*
 * "Delete my account" (spec §10 data rights; plan: delete the user's trips,
 * votes, reviews, stories and photos; keep enquiries as business records,
 * unlinked from the account, anonymised later by the maintenance job).
 *
 * Order matters: storage files first (they aren't covered by foreign keys),
 * then the auth user, whose deletion cascades to profiles, trips, reviews,
 * stories, votes and roles, and sets leads.user_id and reports' reporter
 * to null. Staff accounts are refused, so a team can't lose its last admin
 * by accident and staff replies (which block deletion) stay intact.
 */

export type DeleteAccountResult = { ok: true } | { ok: false; message: string };

const inputSchema = z.object({ confirm: z.string().max(50) }).strict();

export async function deleteMyAccount(input: unknown): Promise<DeleteAccountResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success || parsed.data.confirm.trim().toUpperCase() !== DELETE_CONFIRMATION) {
    return { ok: false, message: `Type ${DELETE_CONFIRMATION} in the box to confirm.` };
  }
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "Please sign in again, then try once more." };
  if (!localRateLimit(`delete-account:${user.id}`, 3, 300).allowed) {
    return { ok: false, message: "Please wait a few minutes before trying again." };
  }
  const roles = await getUserRoles();
  if (roles.some((r) => STAFF_ROLES.includes(r))) {
    return {
      ok: false,
      message: "This account has a staff role. Ask another admin to remove your role in Admin → Team first, then delete the account.",
    };
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return { ok: false, message: "Account deletion isn't available right now. Please email us and we'll delete it for you." };
  }

  // What the deletion will change on public pages, for cache refresh afterwards.
  const [{ data: reviews }, { data: stories }, { data: media }] = await Promise.all([
    admin.from("reviews").select("id, status, target_type, poi_id, destination_id").eq("user_id", user.id),
    admin.from("stories").select("id, status").eq("user_id", user.id),
    admin.from("media").select("id, bucket, path").eq("uploaded_by", user.id),
  ]);

  // 1. Photo files. Published copies are listed in media; unpublished uploads
  //    live under the user's own folder in ugc-pending.
  const byBucket = new Map<string, string[]>();
  for (const m of media ?? []) {
    if (m.bucket === "media-public") continue; // editorial library: never a traveller's
    byBucket.set(m.bucket, [...(byBucket.get(m.bucket) ?? []), m.path]);
  }
  const { data: pending } = await admin.storage.from("ugc-pending").list(user.id, { limit: 1000 });
  for (const file of pending ?? []) {
    byBucket.set("ugc-pending", [...(byBucket.get("ugc-pending") ?? []), `${user.id}/${file.name}`]);
  }
  for (const [bucket, paths] of byBucket) {
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) {
        console.error("delete account: storage remove failed", bucket, error.message);
        return { ok: false, message: "We couldn't delete your photos just now. Nothing has been deleted; please try again." };
      }
    }
  }
  const ugcMedia = (media ?? []).filter((m) => m.bucket !== "media-public").map((m) => m.id);
  if (ugcMedia.length) await admin.from("media").delete().in("id", ugcMedia);

  // 2. The account itself (cascades through the database).
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("delete account: deleteUser failed", error.status, error.message);
    return { ok: false, message: "We couldn't delete your account just now. Please try again, or email us." };
  }

  // 3. Sign out on this device (clears the session cookies) and refresh pages that showed their posts.
  const supabase = await getServerSupabase();
  await supabase?.auth.signOut({ scope: "local" });
  const tags = new Set<string>();
  for (const r of reviews ?? []) {
    if (r.status !== "approved") continue;
    const targetKey = r.target_type === "company" ? "company" : (r.poi_id ?? r.destination_id);
    for (const tag of ugcTags({ kind: "review", id: r.id, userId: user.id, targetKey })) tags.add(tag);
  }
  for (const s of stories ?? []) {
    if (s.status !== "approved") continue;
    for (const tag of ugcTags({ kind: "story", id: s.id, userId: user.id, targetKey: null })) tags.add(tag);
    tags.add(CONTENT_INDEX_TAG);
  }
  for (const tag of tags) updateTag(tag);
  return { ok: true };
}
