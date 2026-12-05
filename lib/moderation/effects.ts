import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidateTag } from "next/cache";
import { CONTENT_INDEX_TAG, entityTag, REVIEWS_TAG, STORIES_TAG } from "@/lib/data/tags";
import { sendEmail } from "@/lib/email/resend";
import { siteUrl } from "@/lib/env";
import { publishUgcPhotos } from "@/lib/media/publish";
import { routes } from "@/lib/routes";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database, Enums } from "@/lib/supabase/database.types";

/*
 * What happens after a review or story is approved, rejected or removed,
 * whoever decided (a moderator, or auto-approval): publish or withdraw its
 * photos, refresh the cached pages that show it, and tell the author.
 * Photo publishing and the author's email address need the service-role
 * client; without it those steps are skipped and logged.
 */

export type UgcKind = "review" | "story";
export type Decision = Exclude<Enums<"moderation_status">, "pending">;

export interface UgcSubject {
  kind: UgcKind;
  id: string;
  userId: string;
  title: string;
  /** Review: the target's id, or "company" (cache tag ratings:<key>); story: null. */
  targetKey: string | null;
  /** What the review is about, for emails ("Radhanagar Beach"). */
  targetName: string | null;
  /** Public page that shows it once approved. */
  publicPath: string;
  /** Story slug (stories only). */
  slug: string | null;
}

type Client = SupabaseClient<Database>;

/** Cache tags of every page that shows this review or story. */
export function ugcTags(subject: Pick<UgcSubject, "kind" | "id" | "userId" | "targetKey">): string[] {
  const tags = [entityTag("traveller", subject.userId)];
  if (subject.kind === "review") {
    tags.push(REVIEWS_TAG);
    if (subject.targetKey) tags.push(entityTag("ratings", subject.targetKey));
  } else {
    tags.push(STORIES_TAG, entityTag("story", subject.id));
  }
  return tags;
}

/** Media ids attached to a review or story (photos, and a story's cover). */
export async function ugcMediaIds(client: Client, kind: UgcKind, id: string): Promise<string[]> {
  const column = kind === "review" ? "review_id" : "story_id";
  const { data } = await client.from("media_attachments").select("media_id").eq(column, id);
  const ids = (data ?? []).map((a) => a.media_id);
  if (kind === "story") {
    const { data: story } = await client.from("stories").select("cover_media_id").eq("id", id).maybeSingle();
    if (story?.cover_media_id) ids.push(story.cover_media_id);
  }
  return [...new Set(ids)];
}

/** Delete the public copies of a removed post's photos (and their rows). */
async function withdrawPhotos(admin: Client, mediaIds: string[]): Promise<void> {
  if (!mediaIds.length) return;
  const { data } = await admin.from("media").select("id, bucket, path").in("id", mediaIds).eq("bucket", "ugc-public");
  const rows = data ?? [];
  if (!rows.length) return;
  await admin.storage.from("ugc-public").remove(rows.map((r) => r.path));
  await admin.from("media").delete().in("id", rows.map((r) => r.id));
}

async function authorEmail(admin: Client, userId: string): Promise<string | null> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) {
    console.error("moderation email: user lookup failed", error.message);
    return null;
  }
  return data.user?.email ?? null;
}

function decisionEmail(subject: UgcSubject, decision: Decision, reason: string | null) {
  const what = subject.kind === "review" ? "review" : "story";
  const about = subject.kind === "review" && subject.targetName ? ` of ${subject.targetName}` : "";
  const named = `“${subject.title}”`;
  const editPath = subject.kind === "review" ? routes.myReviews : routes.myStories;
  if (decision === "approved") {
    return {
      subject: `Your ${what}${about} is live`,
      text: [
        `Thank you! Your ${what} ${named}${about} has been published.`,
        "",
        `See it here: ${siteUrl}${subject.publicPath}`,
        "",
        "Every review and story is read by a person before it goes live, so other travellers can trust what they read.",
      ].join("\n"),
    };
  }
  if (decision === "rejected") {
    return {
      subject: `We couldn't publish your ${what}${about}`,
      text: [
        `Thank you for writing ${named}. Our moderators couldn't publish it as it is.`,
        "",
        `Reason: ${reason ?? "not given"}`,
        "",
        `You can edit it and send it again from your account: ${siteUrl}${editPath}`,
        "",
        "We never reject a review for being negative. If you think we got this wrong, reply to this email.",
      ].join("\n"),
    };
  }
  return {
    subject: `Your ${what}${about} was removed`,
    text: [
      `Your ${what} ${named} has been removed from Andaman Chalo.`,
      "",
      `Reason: ${reason ?? "not given"}`,
      "",
      "If you think we got this wrong, reply to this email.",
    ].join("\n"),
  };
}

export interface EffectsResult {
  photos: { published: number; failed: number } | null;
  emailed: boolean;
}

/**
 * Run the side effects of a decision. `revalidate` refreshes one cache tag:
 * updateTag from a moderator's server action, revalidateTag(tag, "max")
 * from background work.
 */
export async function applyDecisionEffects(
  subject: UgcSubject,
  decision: Decision,
  reason: string | null,
  revalidate: (tag: string) => void,
): Promise<EffectsResult> {
  const admin = getAdminSupabase();
  let photos: EffectsResult["photos"] = null;

  if (admin) {
    const mediaIds = await ugcMediaIds(admin, subject.kind, subject.id);
    if (decision === "approved") {
      const { data: profile } = await admin.from("profiles").select("display_name").eq("id", subject.userId).maybeSingle();
      photos = await publishUgcPhotos(admin, mediaIds, profile?.display_name ?? "Traveller");
    } else if (decision === "removed") {
      await withdrawPhotos(admin, mediaIds);
    }
  } else {
    console.warn("moderation: SUPABASE_SERVICE_ROLE_KEY is not set, so photos were not published or withdrawn");
  }

  for (const tag of ugcTags(subject)) {
    try {
      revalidate(tag);
    } catch (e) {
      console.error(`moderation: could not refresh ${tag}`, e instanceof Error ? e.message : e);
    }
  }
  // Rating badges on cards, sitemaps and llms.txt come from the content index:
  // let them catch up in the background rather than rebuilding every list now.
  try {
    revalidateTag(CONTENT_INDEX_TAG, "max");
  } catch {
    // Outside a request (scripts, tests) there is no cache to refresh.
  }

  let emailed = false;
  const email = admin ? await authorEmail(admin, subject.userId) : null;
  if (email) emailed = await sendEmail({ to: email, ...decisionEmail(subject, decision, reason) });
  return { photos, emailed };
}
