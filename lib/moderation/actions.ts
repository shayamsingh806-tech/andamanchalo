"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { getSessionUser, getUserRoles } from "@/lib/auth/session";
import { entityTag, REVIEWS_TAG, SETTINGS_TAG } from "@/lib/data/tags";
import { reviewTargetInfo } from "@/lib/reviews/data";
import { autoApproveSettingSchema } from "@/lib/reviews/screen-rules";
import { targetKey, type ReviewTarget } from "@/lib/reviews/schema";
import { routes } from "@/lib/routes";
import { getServerSupabase } from "@/lib/supabase/server";
import { applyDecisionEffects, type UgcSubject } from "./effects";

/*
 * Moderator actions. Each runs with the moderator's own client and goes
 * through the database functions (moderate_review, moderate_story,
 * respond_to_review, set_review_verification), which check the role again,
 * refuse self-moderation and write the audit log. Effects that need the
 * service role (publishing photos, emailing the author) follow.
 */

export type ModResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };

const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });

function rpcError(error: { code?: string; message: string }): { ok: false; message: string } {
  if (["PT403", "PT404", "PT422"].includes(error.code ?? "")) return fail(error.message);
  console.error("moderation rpc failed", error.code, error.message);
  return fail("That didn't work. Please try again.");
}

async function staff(roles: readonly ("moderator" | "editor" | "admin")[]) {
  const [user, supabase, mine] = await Promise.all([getSessionUser(), getServerSupabase(), getUserRoles()]);
  if (!user || !supabase) return null;
  if (!mine.some((r) => r === "admin" || roles.includes(r as "moderator" | "editor"))) return null;
  return { user, supabase, roles: mine };
}

const decisionInput = z.object({
  kind: z.enum(["review", "story"]),
  id: z.uuid(),
  decision: z.enum(["approved", "rejected", "removed"]),
  reason: z.string().trim().max(500).optional(),
});

/** Approve, reject (with a reason the author sees) or remove a review or story. */
export async function moderateUgc(input: unknown): Promise<ModResult<{ emailed: boolean; photosPublished: number | null }>> {
  const parsed = decisionInput.safeParse(input);
  if (!parsed.success) return fail("Invalid request.");
  const { kind, id, decision } = parsed.data;
  const reason = parsed.data.reason || null;
  if (decision !== "approved" && !reason) return fail("Give the author a reason.");

  const ctx = await staff(["moderator"]);
  if (!ctx) return fail("Only moderators can do this.");
  const { supabase } = ctx;

  const { error } =
    kind === "review"
      ? await supabase.rpc("moderate_review", { p_review_id: id, p_decision: decision, p_reason: reason ?? undefined })
      : await supabase.rpc("moderate_story", { p_story_id: id, p_decision: decision, p_reason: reason ?? undefined });
  if (error) return rpcError(error);

  let subject: UgcSubject | null = null;
  if (kind === "review") {
    const { data: r } = await supabase
      .from("reviews")
      .select("user_id, title, target_type, poi_id, destination_id")
      .eq("id", id)
      .maybeSingle();
    if (r) {
      const target: ReviewTarget =
        r.target_type === "poi" && r.poi_id
          ? { type: "poi", id: r.poi_id }
          : r.target_type === "destination" && r.destination_id
            ? { type: "destination", id: r.destination_id }
            : { type: "company" };
      const info = await reviewTargetInfo(target);
      subject = {
        kind,
        id,
        userId: r.user_id,
        title: r.title,
        targetKey: targetKey(target),
        targetName: info?.name ?? null,
        publicPath: `${info?.url ?? routes.reviews}#reviews`,
        slug: null,
      };
    }
  } else {
    const { data: s } = await supabase.from("stories").select("user_id, title, slug").eq("id", id).maybeSingle();
    if (s) {
      subject = { kind, id, userId: s.user_id, title: s.title, targetKey: null, targetName: null, publicPath: routes.story(s.slug), slug: s.slug };
    }
  }
  if (!subject) return { ok: true, emailed: false, photosPublished: null };

  const effects = await applyDecisionEffects(subject, decision, reason, updateTag);
  return { ok: true, emailed: effects.emailed, photosPublished: effects.photos?.published ?? null };
}

/** The team's public reply under a review (editors). Empty text is refused. */
export async function respondToReview(input: unknown): Promise<ModResult> {
  const parsed = z.object({ reviewId: z.uuid(), body: z.string().trim().min(2).max(2000) }).safeParse(input);
  if (!parsed.success) return fail("Write a reply of up to 2,000 characters.");
  const ctx = await staff(["editor"]);
  if (!ctx) return fail("Only editors can reply to reviews.");
  const { error } = await ctx.supabase.rpc("respond_to_review", { p_review_id: parsed.data.reviewId, p_body: parsed.data.body });
  if (error) return rpcError(error);
  await refreshReview(ctx.supabase, parsed.data.reviewId);
  return { ok: true };
}

/** Mark a review verified by hand (with a note for the audit log), or clear it (admins). */
export async function setReviewVerification(input: unknown): Promise<ModResult> {
  const parsed = z
    .object({ reviewId: z.uuid(), verified: z.boolean(), note: z.string().trim().max(500).optional() })
    .safeParse(input);
  if (!parsed.success) return fail("Invalid request.");
  const { reviewId, verified, note } = parsed.data;
  if (verified && !note) return fail("Add a note saying how you verified the visit (e.g. the booking reference you checked).");
  const ctx = await staff([]);
  if (!ctx) return fail("Only admins can verify reviews.");
  const { error } = await ctx.supabase.rpc("set_review_verification", {
    p_review_id: reviewId,
    p_kind: verified ? "manual" : "none",
    p_note: note || undefined,
  });
  if (error) return rpcError(error);
  await refreshReview(ctx.supabase, reviewId);
  return { ok: true };
}

/** Close a report without action. (Removing the content closes its reports automatically.) */
export async function dismissReport(input: unknown): Promise<ModResult> {
  const parsed = z.object({ id: z.uuid(), note: z.string().trim().max(1000).optional() }).safeParse(input);
  if (!parsed.success) return fail("Invalid request.");
  const ctx = await staff(["moderator"]);
  if (!ctx) return fail("Only moderators can do this.");
  const { error } = await ctx.supabase
    .from("content_reports")
    .update({ status: "dismissed", handled_by: ctx.user.id, handled_at: new Date().toISOString(), resolution_note: parsed.data.note || null })
    .eq("id", parsed.data.id)
    .eq("status", "open");
  if (error) return rpcError(error);
  return { ok: true };
}

/** Auto-approval by trust level (admins). Off by default; see lib/moderation/prescreen.ts. */
export async function setAutoApprove(input: unknown): Promise<ModResult> {
  const parsed = z.object({ enabled: z.boolean(), minTrustLevel: z.number().int().min(1).max(5) }).safeParse(input);
  if (!parsed.success) return fail("Choose a trust level from 1 to 5.");
  const ctx = await staff([]);
  if (!ctx) return fail("Only admins can change this.");
  const value = autoApproveSettingSchema.parse({ enabled: parsed.data.enabled, min_trust_level: parsed.data.minTrustLevel });
  const { error } = await ctx.supabase
    .from("site_settings")
    .upsert({ key: "auto_approve", value, is_public: false, updated_by: ctx.user.id }, { onConflict: "key" });
  if (error) return rpcError(error);
  updateTag(SETTINGS_TAG);
  return { ok: true };
}

/** A reply or verification changed an approved review: refresh where it shows. */
async function refreshReview(supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>, reviewId: string) {
  const { data: r } = await supabase.from("reviews").select("user_id, target_type, poi_id, destination_id").eq("id", reviewId).maybeSingle();
  if (!r) return;
  const key = r.target_type === "company" ? "company" : (r.poi_id ?? r.destination_id);
  updateTag(REVIEWS_TAG);
  if (key) updateTag(entityTag("ratings", key));
  updateTag(entityTag("traveller", r.user_id));
}
