"use server";

import { io } from "next/cache";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { notifyAdmin } from "@/lib/email/resend";
import { getWhatsappNumber } from "@/lib/data/settings";
import { siteUrl } from "@/lib/env";
import { localRateLimit, rateLimit } from "@/lib/rate-limit";
import { getClientIp, privacyHash } from "@/lib/request";
import { safeNextPath } from "@/lib/routes";
import { verifyTurnstile } from "@/lib/security/turnstile";
import { whatsappLink } from "@/lib/site";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { getPlannerCatalog } from "./catalog.server";
import { scheduleTrip, snapshotPlan } from "./engine";
import { QUOTE_CONSENT_VERSION } from "./quote-consent";
import { tripInputsSchema, tripPlanSchema, uuidString } from "./schema";
import { inputsLines, dayLines, quoteText } from "./share";

/*
 * "Get this trip quoted": saves a lead (service role, after Turnstile and
 * rate limits), emails the team, and returns a WhatsApp link with the trip
 * so the traveller can also message us directly. When the database or email
 * isn't configured the WhatsApp link still works.
 */

const quoteSchema = z
  .object({
    name: z.string().trim().min(1, "Please tell us your name.").max(100),
    email: z.email("Please enter a valid email address.").max(254).toLowerCase(),
    phone: z
      .string()
      .trim()
      .max(30)
      .regex(/^[+0-9 ()-]*$/, "Phone numbers can only have digits, spaces, +, ( ) and -.")
      .optional()
      .transform((v) => (v ? v : undefined)),
    whatsappOptIn: z.boolean(),
    message: z.string().trim().max(2000).optional(),
    consent: z.literal(true, "Please agree so we can contact you about this trip."),
    inputs: tripInputsSchema,
    plan: tripPlanSchema,
    tripId: uuidString.nullable().optional(),
    shareUrl: z.url().max(300).nullable().optional(),
    sourcePath: z.string().max(500).optional(),
    turnstileToken: z.string().max(2048).nullable().optional(),
  })
  .strict();

export type QuoteInput = z.input<typeof quoteSchema>;

export type QuoteResult =
  | { ok: true; saved: boolean; whatsappUrl: string | null }
  | { ok: false; message: string; field?: string };

/** The first day of the travel month, for leads.travel_month (YYYY-MM-01). */
async function travelMonthDate(month: number | null, startDate: string | null): Promise<string | null> {
  if (startDate) return `${startDate.slice(0, 7)}-01`;
  if (!month) return null;
  await io();
  const now = new Date();
  // The next time that month comes round (this year if it hasn't passed).
  const year = month >= now.getUTCMonth() + 1 ? now.getUTCFullYear() : now.getUTCFullYear() + 1;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

export async function requestQuote(input: unknown): Promise<QuoteResult> {
  const parsed = quoteSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { ok: false, message: issue.message, field: typeof issue.path[0] === "string" ? issue.path[0] : undefined };
  }
  const q = parsed.data;

  const ip = await getClientIp();
  const ipHash = privacyHash(`ip:${ip}`);
  if (!localRateLimit(`quote:${ipHash}`, 10, 60).allowed) {
    return { ok: false, message: "Too many requests. Please wait a minute and try again." };
  }
  const [byIp, byEmail] = await Promise.all([
    rateLimit(`quote:ip:${ipHash}`, 5, 3600),
    rateLimit(`quote:email:${privacyHash(q.email)}`, 3, 3600),
  ]);
  if (!byIp.allowed || !byEmail.allowed) {
    return { ok: false, message: "We've already received a few requests from you. We'll be in touch soon." };
  }
  if (!(await verifyTurnstile(q.turnstileToken, ip))) {
    return { ok: false, message: "Please complete the check below the form and try again.", field: "turnstile" };
  }

  const catalog = await getPlannerCatalog();
  const scheduled = scheduleTrip(q.plan, q.inputs, catalog);
  const plan = snapshotPlan(q.plan, scheduled);
  const shareUrl = q.shareUrl && q.shareUrl.startsWith(`${siteUrl}/`) ? q.shareUrl : null;
  const whatsappUrl = whatsappLink(await getWhatsappNumber(), quoteText(plan, q.inputs, catalog, shareUrl));

  const user = await getSessionUser();
  // Link the saved trip only if it really is this traveller's (RLS answers for us).
  let tripId: string | null = null;
  if (user && q.tripId) {
    const supabase = await getServerSupabase();
    const { data } = (await supabase?.from("trips").select("id").eq("id", q.tripId).maybeSingle()) ?? { data: null };
    tripId = data?.id ?? null;
  }

  const admin = getAdminSupabase();
  let saved = false;
  if (admin) {
    const { error } = await admin.from("leads").insert({
      user_id: user?.id ?? null,
      name: q.name,
      email: q.email,
      phone: q.phone ?? null,
      whatsapp_opt_in: q.whatsappOptIn,
      travel_start: q.inputs.startDate,
      travel_month: await travelMonthDate(q.inputs.month, q.inputs.startDate),
      days: q.inputs.days,
      adults: q.inputs.adults,
      children: q.inputs.children,
      traveller_type: q.inputs.travellerType,
      budget_level: q.inputs.budgetLevel,
      budget_inr: q.inputs.budgetInr,
      message: q.message || null,
      trip_id: tripId,
      trip_snapshot: { inputs: q.inputs, plan },
      source: "itinerary_quote",
      source_path: q.sourcePath ? safeNextPath(q.sourcePath, "") || null : null,
      consent_version: QUOTE_CONSENT_VERSION,
      ip_hash: ipHash,
    });
    if (error) {
      console.error("lead insert failed", error.code, error.message);
    } else {
      saved = true;
    }
  }

  const emailed = await notifyAdmin(
    `New trip quote request: ${plan.title}`,
    [
      `Name: ${q.name}`,
      `Email: ${q.email}`,
      q.phone ? `Phone: ${q.phone}${q.whatsappOptIn ? " (happy to chat on WhatsApp)" : ""}` : null,
      q.message ? `\nMessage:\n${q.message}` : null,
      "",
      `Trip: ${plan.title}`,
      ...inputsLines(q.inputs, catalog),
      "",
      ...dayLines(plan, q.inputs, catalog),
      shareUrl ? `\n${shareUrl}` : null,
      saved ? "\nSaved in the admin leads list." : "\nNot saved in the database (not configured or failed): reply from this email.",
    ]
      .filter((line) => line !== null)
      .join("\n"),
    q.email,
  );

  // Nothing reached us: without WhatsApp there's no way to send the request at all.
  if (!saved && !emailed && !whatsappUrl) {
    return { ok: false, message: "We couldn't send your request right now. Please try again later." };
  }
  return { ok: true, saved: saved || emailed, whatsappUrl };
}
