"use server";

import { headers } from "next/headers";
import { revalidateTag, updateTag } from "next/cache";
import { z } from "zod";
import { runAfter } from "@/lib/after";
import { getSessionUser } from "@/lib/auth/session";
import { entityTag } from "@/lib/data/tags";
import { notifyAdmin } from "@/lib/email/resend";
import { siteUrl } from "@/lib/env";
import { attachUploadedPhotos, removePhotos } from "@/lib/media/ugc";
import { ugcTags, type UgcSubject } from "@/lib/moderation/effects";
import { prescreen } from "@/lib/moderation/prescreen";
import { localRateLimit } from "@/lib/rate-limit";
import { getClientIp, privacyHash } from "@/lib/request";
import { routes } from "@/lib/routes";
import { verifyTurnstile } from "@/lib/security/turnstile";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { reviewTargetInfo } from "./data";
import { monthToDate, reviewInputSchema, targetKey, type ReviewTarget } from "./schema";

/*
 * Writing reviews. Every write goes through the signed-in user's own
 * Supabase client, so row-level security and column grants decide what they
 * can touch; the database also enforces one review per item, the daily caps
 * and the field limits. New and edited reviews are `pending` until a
 * moderator approves them; the pre-screen runs after the response.
 */

export type UgcActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: "login" | "invalid" | "not_found" | "limit" | "unavailable" | "duplicate"; message: string; field?: string };

type Failure = Extract<UgcActionResult, { ok: false }>;
const fail = (error: Failure["error"], message: string, field?: string): Failure => ({ ok: false, error, message, field });

const LOGIN = fail("login", "Please log in first.");
const UNAVAILABLE = fail("unavailable", "Reviews aren't available right now. Please try again later.");

/** Postgres errors raised by the UGC triggers and constraints, in visitor terms. */
function dbError(error: { code?: string; message: string }, what = "review"): Failure {
  if (error.code === "PT429") return fail("limit", `You've posted a lot today. Please try again tomorrow.`);
  if (error.code === "PT403") return fail("unavailable", error.message || "This account can't post right now.");
  if (error.code === "PT422") return fail("invalid", error.message);
  if (error.code === "23505") return fail("duplicate", `You've already written a ${what} for this. Edit it instead.`);
  if (error.code === "23514") return fail("invalid", `Some details of your ${what} aren't valid. Please check and try again.`);
  console.error(`${what} write failed`, error.code, error.message);
  return fail("unavailable", `We couldn't save your ${what}. Please try again.`);
}

async function userClient() {
  const [user, supabase] = await Promise.all([getSessionUser(), getServerSupabase()]);
  if (!supabase) return { error: UNAVAILABLE } as const;
  if (!user) return { error: LOGIN } as const;
  return { error: null, user, supabase } as const;
}

function currentMonth(): string {
  // India Standard Time: a review written on the 1st in India is "this month".
  return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 7);
}

const targetColumns = (t: ReviewTarget) =>
  t.type === "company"
    ? { target_type: "company" as const, poi_id: null, destination_id: null }
    : t.type === "poi"
      ? { target_type: "poi" as const, poi_id: t.id, destination_id: null }
      : { target_type: "destination" as const, poi_id: null, destination_id: t.id };

export async function submitReview(
  input: unknown,
): Promise<UgcActionResult<{ id: string; status: "pending" | "approved" | "rejected" | "removed"; photosSkipped: number }>> {
  const parsed = reviewInputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return fail("invalid", issue.message, typeof issue.path[0] === "string" ? issue.path[0] : undefined);
  }
  const r = parsed.data;
  if (r.visitedMonth > currentMonth()) return fail("invalid", "The month you visited can't be in the future.", "visitedMonth");

  const client = await userClient();
  if (client.error) return client.error;
  const { user, supabase } = client;

  if (!localRateLimit(`review:${user.id}`, 20, 600).allowed) {
    return fail("limit", "You're posting very quickly. Please wait a few minutes and try again.");
  }
  const ip = await getClientIp();
  if (!(await verifyTurnstile(r.turnstileToken, ip))) {
    return fail("invalid", "Please complete the check above the button and try again.", "turnstile");
  }

  const info = await reviewTargetInfo(r.target);
  if (!info) return fail("not_found", "We couldn't find the place you're reviewing.");

  const values = {
    rating: r.rating,
    rating_value: r.aspects.value ?? null,
    rating_experience: r.aspects.experience ?? null,
    rating_safety: r.aspects.safety ?? null,
    rating_staff: r.aspects.staff ?? null,
    rating_cleanliness: r.aspects.cleanliness ?? null,
    title: r.title,
    body: r.body,
    tips: r.tips,
    visited_month: monthToDate(r.visitedMonth),
    traveller_type: r.travellerType,
  };

  // One review per user per item: edit the existing one if there is one.
  const cols = targetColumns(r.target);
  let existing = supabase.from("reviews").select("id, status").eq("user_id", user.id).eq("target_type", cols.target_type);
  if (cols.poi_id) existing = existing.eq("poi_id", cols.poi_id);
  if (cols.destination_id) existing = existing.eq("destination_id", cols.destination_id);
  const { data: before, error: readError } = await existing.maybeSingle();
  if (readError) return dbError(readError);
  if (before?.status === "removed") {
    return fail("invalid", "This review was removed by a moderator and can't be edited.");
  }

  let id: string;
  if (before) {
    const { error } = await supabase.from("reviews").update(values).eq("id", before.id);
    if (error) return dbError(error);
    id = before.id;
  } else {
    const ua = (await headers()).get("user-agent") ?? "";
    const { data, error } = await supabase
      .from("reviews")
      .insert({ ...values, ...cols, ip_hash: privacyHash(`ip:${ip}`), ua_hash: ua ? privacyHash(`ua:${ua}`) : null })
      .select("id")
      .single();
    if (error) return dbError(error);
    id = data.id;
  }

  // Photos: drop the ones the traveller removed, then add new uploads.
  await removePhotos(supabase, { reviewId: id }, r.keepPhotoIds);
  const added = await attachUploadedPhotos(
    supabase,
    user.id,
    { reviewId: id },
    r.newPhotos,
    `Traveller photo of ${info.name}`,
    r.keepPhotoIds.length,
  );

  const { data: after } = await supabase.from("reviews").select("status").eq("id", id).single();
  const status = after?.status ?? "pending";

  const subject: UgcSubject = {
    kind: "review",
    id,
    userId: user.id,
    title: r.title,
    targetKey: targetKey(r.target),
    targetName: info.name,
    publicPath: `${info.url}#reviews`,
    slug: null,
  };
  // An approved review that was edited is hidden until it's approved again.
  if (before?.status === "approved" && status !== "approved") {
    for (const tag of ugcTags(subject)) updateTag(tag);
  }
  // New, edited or resubmitted: screen it again for the moderators.
  if (status === "pending") {
    const text = [r.title, r.body, r.tips].filter(Boolean).join("\n\n");
    runAfter(() => prescreen({ subject, text, aboutLabel: `${info.name} (${info.kind})` }));
  }
  return { ok: true, id, status, photosSkipped: added.skipped };
}

export async function deleteReview(id: unknown): Promise<UgcActionResult> {
  const parsedId = z.uuid().safeParse(id);
  if (!parsedId.success) return fail("invalid", "That review doesn't exist.");
  const client = await userClient();
  if (client.error) return client.error;
  const { user, supabase } = client;

  const { data: review } = await supabase
    .from("reviews")
    .select("id, status, target_type, poi_id, destination_id, title")
    .eq("id", parsedId.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!review) return fail("not_found", "We couldn't find that review.");

  await removePhotos(supabase, { reviewId: review.id }, []);
  // Published photo copies can only be removed with the service role.
  const admin = getAdminSupabase();
  if (admin) {
    const { data: media } = await admin.from("media_attachments").select("media_id").eq("review_id", review.id);
    const ids = (media ?? []).map((m) => m.media_id);
    if (ids.length) {
      const { data: rows } = await admin.from("media").select("id, path").in("id", ids).eq("bucket", "ugc-public");
      if (rows?.length) {
        await admin.storage.from("ugc-public").remove(rows.map((x) => x.path));
        await admin.from("media").delete().in("id", rows.map((x) => x.id));
      }
    }
  }
  const { error } = await supabase.from("reviews").delete().eq("id", review.id);
  if (error) return dbError(error);

  if (review.status === "approved") {
    const key = review.target_type === "company" ? "company" : (review.poi_id ?? review.destination_id)!;
    for (const tag of ugcTags({ kind: "review", id: review.id, userId: user.id, targetKey: key })) updateTag(tag);
  }
  return { ok: true };
}

/** Mark a review helpful, or take the vote back. Returns the new count. */
export async function toggleHelpful(reviewId: unknown): Promise<UgcActionResult<{ voted: boolean; count: number }>> {
  const parsedId = z.uuid().safeParse(reviewId);
  if (!parsedId.success) return fail("invalid", "That review doesn't exist.");
  const client = await userClient();
  if (client.error) return fail("login", "Log in to vote.");
  const { user, supabase } = client;
  if (!localRateLimit(`vote:${user.id}`, 30, 60).allowed) return fail("limit", "Please slow down a little.");

  const { data: mine } = await supabase
    .from("review_votes")
    .select("review_id")
    .eq("review_id", parsedId.data)
    .eq("user_id", user.id)
    .maybeSingle();
  const { error } = mine
    ? await supabase.from("review_votes").delete().eq("review_id", parsedId.data).eq("user_id", user.id)
    : await supabase.from("review_votes").insert({ review_id: parsedId.data });
  if (error) {
    // RLS: you can't vote for your own review or one that isn't published.
    if (error.code === "42501") return fail("invalid", "You can't vote for this review.");
    return dbError(error, "vote");
  }

  const { data: review } = await supabase
    .from("reviews")
    .select("helpful_count, target_type, poi_id, destination_id")
    .eq("id", parsedId.data)
    .single();
  if (review) {
    const key = review.target_type === "company" ? "company" : (review.poi_id ?? review.destination_id)!;
    // Counts on cached pages may lag a little: refresh in the background.
    revalidateTag(entityTag("ratings", key), "max");
  }
  return { ok: true, voted: !mine, count: review?.helpful_count ?? 0 };
}

/** Which of these reviews the signed-in user has marked helpful. */
export async function myHelpfulVotes(reviewIds: unknown): Promise<string[]> {
  const ids = z.array(z.uuid()).max(50).safeParse(reviewIds);
  if (!ids.success || !ids.data.length) return [];
  const client = await userClient();
  if (client.error) return [];
  const { data } = await client.supabase
    .from("review_votes")
    .select("review_id")
    .eq("user_id", client.user.id)
    .in("review_id", ids.data);
  return (data ?? []).map((v) => v.review_id);
}

const REPORT_REASONS = ["spam", "offensive", "personal_data", "fake", "off_topic", "other"] as const;

const reportSchema = z
  .object({
    kind: z.enum(["review", "story"]),
    id: z.uuid(),
    reason: z.enum(REPORT_REASONS, "Choose a reason."),
    details: z.string().trim().max(1000).optional().transform((v) => v || null),
  })
  .strict();

/** "Report review" / "Report story": goes to the moderators' queue. */
export async function reportContent(input: unknown): Promise<UgcActionResult> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", parsed.error.issues[0]!.message);
  const client = await userClient();
  if (client.error) return fail("login", "Log in to report this.");
  const { user, supabase } = client;
  if (!localRateLimit(`report:${user.id}`, 10, 600).allowed) return fail("limit", "Please wait a few minutes before reporting more.");

  const { kind, id, reason, details } = parsed.data;
  const { error } = await supabase
    .from("content_reports")
    .insert({ review_id: kind === "review" ? id : null, story_id: kind === "story" ? id : null, reason, details });
  if (error) {
    if (error.code === "23505") return fail("duplicate", "You've already reported this. Thank you, we'll take a look.");
    return dbError(error, "report");
  }
  await notifyAdmin(
    `New report: ${kind} (${reason})`,
    [`A visitor reported a ${kind} as ${reason}.`, details ? `\nDetails: ${details}` : "", `\n${siteUrl}${routes.moderation}?tab=reports`].join("\n"),
  );
  return { ok: true };
}
