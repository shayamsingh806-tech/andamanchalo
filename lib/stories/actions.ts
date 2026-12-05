"use server";

import { headers } from "next/headers";
import { updateTag } from "next/cache";
import { z } from "zod";
import { runAfter } from "@/lib/after";
import { getSessionUser } from "@/lib/auth/session";
import { richTextToPlain } from "@/lib/content/rich-text";
import { getContentIndex } from "@/lib/data/content-index";
import { attachUploadedPhotos, insertUploadedMedia, removePhotos } from "@/lib/media/ugc";
import { ugcMediaIds, ugcTags, type UgcSubject } from "@/lib/moderation/effects";
import { prescreen } from "@/lib/moderation/prescreen";
import { localRateLimit } from "@/lib/rate-limit";
import { getClientIp, privacyHash } from "@/lib/request";
import type { UgcActionResult } from "@/lib/reviews/actions";
import { routes } from "@/lib/routes";
import { verifyTurnstile } from "@/lib/security/turnstile";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Json, TablesInsert } from "@/lib/supabase/database.types";
import { getServerSupabase } from "@/lib/supabase/server";
import { storyInputSchema, storyLinks } from "./schema";

/*
 * Writing traveller stories. Same model as reviews: the user's own client
 * (row-level security, column grants, daily caps in the database), new and
 * edited stories wait for a moderator, and the pre-screen runs afterwards.
 */

type Failure = Extract<UgcActionResult, { ok: false }>;
const fail = (error: Failure["error"], message: string, field?: string): Failure => ({ ok: false, error, message, field });

function dbError(error: { code?: string; message: string }): Failure {
  if (error.code === "PT429") return fail("limit", "You've posted a lot today. Please try again tomorrow.");
  if (error.code === "PT403") return fail("unavailable", error.message || "This account can't post right now.");
  if (error.code === "PT422") return fail("invalid", error.message);
  if (error.code === "23514") return fail("invalid", "Your story is too long, or some details aren't valid.");
  if (error.code === "42501") return fail("invalid", "You can only link your own trips and photos.");
  console.error("story write failed", error.code, error.message);
  return fail("unavailable", "We couldn't save your story. Please try again.");
}

const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export async function saveStory(
  input: unknown,
): Promise<UgcActionResult<{ id: string; slug: string; status: "pending" | "approved" | "rejected" | "removed"; photosSkipped: number }>> {
  const parsed = storyInputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return fail("invalid", issue.message, typeof issue.path[0] === "string" ? issue.path[0] : undefined);
  }
  const s = parsed.data;
  if (s.tripStart && s.tripStart > todayIst()) return fail("invalid", "Stories are about trips you've taken: the start date can't be in the future.", "tripStart");

  const [user, supabase] = await Promise.all([getSessionUser(), getServerSupabase()]);
  if (!supabase) return fail("unavailable", "Stories aren't available right now. Please try again later.");
  if (!user) return fail("login", "Please log in first.");
  if (!localRateLimit(`story:${user.id}`, 20, 600).allowed) {
    return fail("limit", "You're saving very quickly. Please wait a few minutes and try again.");
  }
  const ip = await getClientIp();
  if (!(await verifyTurnstile(s.turnstileToken, ip))) {
    return fail("invalid", "Please complete the check above the button and try again.", "turnstile");
  }

  // Only link pages that exist (and are published).
  const index = await getContentIndex();
  const destinationIds = [...new Set(s.destinationIds)].filter((id) => index.destinations.some((d) => d.id === id));
  const poiIds = [...new Set(s.poiIds)].filter((id) => index.pois.some((p) => p.id === id));

  let before: { id: string; status: string; cover_media_id: string | null } | null = null;
  if (s.id) {
    const { data } = await supabase
      .from("stories")
      .select("id, status, cover_media_id")
      .eq("id", s.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!data) return fail("not_found", "We couldn't find that story.");
    if (data.status === "removed") return fail("invalid", "This story was removed by a moderator and can't be edited.");
    before = data;
  }

  // Cover: keep the current one, or record the new upload.
  let coverId: string | null = s.keepCoverId && s.keepCoverId === before?.cover_media_id ? s.keepCoverId : null;
  if (s.newCover) {
    coverId = await insertUploadedMedia(supabase, user.id, "story", s.newCover, `Cover photo for “${s.title}”`);
    if (!coverId) return fail("invalid", "The cover photo couldn't be saved. Please upload it again.", "newCover");
  }

  const values = {
    title: s.title,
    excerpt: s.excerpt,
    body: s.body as unknown as Json,
    cover_media_id: coverId,
    trip_start: s.tripStart,
    trip_end: s.tripEnd,
    trip_id: s.tripId,
  };

  let id: string;
  let slug: string;
  if (before) {
    const { data, error } = await supabase.from("stories").update(values).eq("id", before.id).select("id, slug").single();
    if (error) return dbError(error);
    ({ id, slug } = data);
  } else {
    const ua = (await headers()).get("user-agent") ?? "";
    // No slug: the stories_before_write trigger derives a unique one from the title.
    const row = { ...values, ip_hash: privacyHash(`ip:${ip}`), ua_hash: ua ? privacyHash(`ua:${ua}`) : null } as TablesInsert<"stories">;
    const { data, error } = await supabase.from("stories").insert(row).select("id, slug").single();
    if (error) return dbError(error);
    ({ id, slug } = data);
  }

  // A replaced cover that was never published is deleted with its upload.
  if (before?.cover_media_id && before.cover_media_id !== coverId) {
    const { data: old } = await supabase
      .from("media")
      .select("id, bucket, path")
      .eq("id", before.cover_media_id)
      .eq("bucket", "ugc-pending")
      .maybeSingle();
    if (old) {
      await supabase.storage.from("ugc-pending").remove([old.path]);
      await supabase.from("media").delete().eq("id", old.id);
    }
  }

  // Places visited: replace the lists.
  await Promise.all([
    supabase.from("story_destinations").delete().eq("story_id", id),
    supabase.from("story_pois").delete().eq("story_id", id),
  ]);
  if (destinationIds.length) {
    await supabase.from("story_destinations").insert(destinationIds.map((destination_id) => ({ story_id: id, destination_id })));
  }
  if (poiIds.length) {
    await supabase.from("story_pois").insert(poiIds.map((poi_id) => ({ story_id: id, poi_id })));
  }

  await removePhotos(supabase, { storyId: id }, s.keepPhotoIds);
  const added = await attachUploadedPhotos(
    supabase,
    user.id,
    { storyId: id },
    s.newPhotos,
    `Photo from the story “${s.title}”`,
    s.keepPhotoIds.length,
    "gallery",
  );

  const { data: after } = await supabase.from("stories").select("status").eq("id", id).single();
  const status = after?.status ?? "pending";
  const subject: UgcSubject = {
    kind: "story",
    id,
    userId: user.id,
    title: s.title,
    targetKey: null,
    targetName: null,
    publicPath: routes.story(slug),
    slug,
  };
  if (before?.status === "approved" && status !== "approved") {
    for (const tag of ugcTags(subject)) updateTag(tag);
  }
  if (status === "pending") {
    const places = [
      ...destinationIds.map((d) => index.destinations.find((x) => x.id === d)?.name),
      ...poiIds.map((p) => index.pois.find((x) => x.id === p)?.name),
    ].filter(Boolean);
    const text = [s.title, s.excerpt, richTextToPlain(s.body), ...storyLinks(s.body)].filter(Boolean).join("\n\n");
    runAfter(() =>
      prescreen({ subject, text, aboutLabel: `a trip to the Andaman Islands${places.length ? ` (${places.join(", ")})` : ""}` }),
    );
  }
  return { ok: true, id, slug, status, photosSkipped: added.skipped };
}

export async function deleteStory(id: unknown): Promise<UgcActionResult> {
  const parsedId = z.uuid().safeParse(id);
  if (!parsedId.success) return fail("invalid", "That story doesn't exist.");
  const [user, supabase] = await Promise.all([getSessionUser(), getServerSupabase()]);
  if (!supabase) return fail("unavailable", "Stories aren't available right now.");
  if (!user) return fail("login", "Please log in first.");

  const { data: story } = await supabase
    .from("stories")
    .select("id, status, slug, cover_media_id")
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!story) return fail("not_found", "We couldn't find that story.");

  // Collect photos before the attachments go; delete private uploads ourselves
  // and published copies with the service role when it's configured.
  const admin = getAdminSupabase();
  const mediaIds = await ugcMediaIds(supabase, "story", story.id);
  await removePhotos(supabase, { storyId: story.id }, []);
  const { error } = await supabase.from("stories").delete().eq("id", story.id);
  if (error) return dbError(error);

  const { data: leftovers } = await (admin ?? supabase).from("media").select("id, bucket, path").in("id", mediaIds);
  for (const m of leftovers ?? []) {
    const client = m.bucket === "ugc-public" ? admin : supabase;
    if (!client) continue;
    await client.storage.from(m.bucket).remove([m.path]);
    await client.from("media").delete().eq("id", m.id);
  }

  if (story.status === "approved") {
    for (const tag of ugcTags({ kind: "story", id: story.id, userId: user.id, targetKey: null })) updateTag(tag);
  }
  return { ok: true };
}
