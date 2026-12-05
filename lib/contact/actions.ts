"use server";

import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { notifyAdmin } from "@/lib/email/resend";
import { localRateLimit, rateLimit } from "@/lib/rate-limit";
import { getClientIp, privacyHash } from "@/lib/request";
import { safeNextPath } from "@/lib/routes";
import { verifyTurnstile } from "@/lib/security/turnstile";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { CONTACT_CONSENT_VERSION } from "./consent";

/*
 * The /contact form: saves a lead (source contact_form) with the service
 * role after validation, Turnstile and rate limits, and emails the team.
 * Same protections as the trip quote form (lib/itinerary/quote.ts).
 */

const contactSchema = z
  .object({
    name: z.string().trim().min(1, "Please tell us your name.").max(100, "Please keep your name under 100 characters."),
    email: z.email("Please enter a valid email address.").max(254).toLowerCase(),
    phone: z
      .string()
      .trim()
      .max(30)
      .regex(/^[+0-9 ()-]*$/, "Phone numbers can only have digits, spaces, +, ( ) and -.")
      .optional()
      .transform((v) => (v ? v : undefined)),
    whatsappOptIn: z.boolean(),
    message: z
      .string()
      .trim()
      .min(10, "Please write a little more so we can help (at least 10 characters).")
      .max(2000, "Please keep your message under 2,000 characters."),
    consent: z.literal(true, "Please agree so we can reply to you."),
    sourcePath: z.string().max(500).optional(),
    turnstileToken: z.string().max(2048).nullable().optional(),
  })
  .strict();

export type ContactInput = z.input<typeof contactSchema>;
export type ContactResult = { ok: true } | { ok: false; message: string; field?: string };

export async function sendContactMessage(input: unknown): Promise<ContactResult> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { ok: false, message: issue.message, field: typeof issue.path[0] === "string" ? issue.path[0] : undefined };
  }
  const c = parsed.data;

  const ip = await getClientIp();
  const ipHash = privacyHash(`ip:${ip}`);
  if (!localRateLimit(`contact:${ipHash}`, 10, 60).allowed) {
    return { ok: false, message: "Too many messages. Please wait a minute and try again." };
  }
  const [byIp, byEmail] = await Promise.all([
    rateLimit(`contact:ip:${ipHash}`, 5, 3600),
    rateLimit(`contact:email:${privacyHash(c.email)}`, 3, 3600),
  ]);
  if (!byIp.allowed || !byEmail.allowed) {
    return { ok: false, message: "We've already received a few messages from you. We'll reply soon." };
  }
  if (!(await verifyTurnstile(c.turnstileToken, ip))) {
    return { ok: false, message: "Please complete the check below the form and try again.", field: "turnstile" };
  }

  const user = await getSessionUser();
  const admin = getAdminSupabase();
  let saved = false;
  if (admin) {
    const { error } = await admin.from("leads").insert({
      user_id: user?.id ?? null,
      name: c.name,
      email: c.email,
      phone: c.phone ?? null,
      whatsapp_opt_in: c.whatsappOptIn,
      message: c.message,
      source: "contact_form",
      source_path: c.sourcePath ? safeNextPath(c.sourcePath, "") || null : null,
      consent_version: CONTACT_CONSENT_VERSION,
      ip_hash: ipHash,
    });
    if (error) console.error("contact lead insert failed", error.code, error.message);
    else saved = true;
  }

  const emailed = await notifyAdmin(
    `New message from ${c.name}`,
    [
      `Name: ${c.name}`,
      `Email: ${c.email}`,
      c.phone ? `Phone: ${c.phone}${c.whatsappOptIn ? " (happy to chat on WhatsApp)" : ""}` : null,
      `\nMessage:\n${c.message}`,
      saved ? "\nSaved in the admin leads list." : "\nNot saved in the database (not configured or failed): reply from this email.",
    ]
      .filter((line) => line !== null)
      .join("\n"),
    c.email,
  );

  if (!saved && !emailed) {
    return { ok: false, message: "We couldn't send your message right now. Please try again later, or use WhatsApp or email." };
  }
  return { ok: true };
}
