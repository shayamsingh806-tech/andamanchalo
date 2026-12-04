"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { siteUrl } from "@/lib/env";
import { getClientIp, privacyHash } from "@/lib/request";
import { rateLimit } from "@/lib/rate-limit";
import { routes, safeNextPath } from "@/lib/routes";
import { getServerSupabase } from "@/lib/supabase/server";

export type OtpState =
  | { status: "idle" }
  | { status: "code-sent"; email: string }
  | { status: "error"; message: string; email?: string };

const emailSchema = z.email({ error: "Please enter a valid email address." }).max(254).toLowerCase();
const codeSchema = z.string().regex(/^\d{6}$/, { error: "Enter the 6-digit code from the email." });

const NOT_CONFIGURED: OtpState = {
  status: "error",
  message: "Sign-in isn't available right now. Please try again later.",
};
const tooMany = (email?: string): OtpState => ({
  status: "error",
  message: "Too many attempts. Please wait a few minutes and try again.",
  email,
});

/** Step 1: email a 6-digit code (the same email also carries a sign-in link). */
export async function sendOtp(_prev: OtpState, formData: FormData): Promise<OtpState> {
  const raw = formData.get("email");
  const parsed = emailSchema.safeParse(raw);
  if (!parsed.success) {
    // Echo the input back so the user can correct it (React resets the form after an action).
    return { status: "error", message: parsed.error.issues[0]!.message, email: typeof raw === "string" ? raw.slice(0, 254) : undefined };
  }
  const email = parsed.data;

  const ip = privacyHash(await getClientIp());
  const [byIp, byEmail] = await Promise.all([
    rateLimit(`otp-send:ip:${ip}`, 10, 3600),
    rateLimit(`otp-send:email:${privacyHash(email)}`, 5, 3600),
  ]);
  if (!byIp.allowed || !byEmail.allowed) return tooMany(email);

  const supabase = await getServerSupabase();
  if (!supabase) return NOT_CONFIGURED;

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, emailRedirectTo: `${siteUrl}${routes.account}` },
  });
  if (error) {
    if (error.status === 429) return tooMany(email);
    console.error("signInWithOtp failed", error.status, error.code);
    return { status: "error", message: "We couldn't send the code. Please try again.", email };
  }
  // Same answer whether or not the account existed, so emails can't be probed.
  return { status: "code-sent", email };
}

/** Step 2: check the code, set the session cookie and go to `next`. */
export async function verifyOtp(_prev: OtpState, formData: FormData): Promise<OtpState> {
  const email = emailSchema.safeParse(formData.get("email"));
  if (!email.success) return { status: "error", message: "Please start again with your email address." };
  const code = codeSchema.safeParse(formData.get("code"));
  if (!code.success) {
    return { status: "error", message: code.error.issues[0]!.message, email: email.data };
  }

  const limit = await rateLimit(`otp-verify:email:${privacyHash(email.data)}`, 10, 900);
  if (!limit.allowed) return tooMany(email.data);

  const supabase = await getServerSupabase();
  if (!supabase) return NOT_CONFIGURED;

  const { error } = await supabase.auth.verifyOtp({ email: email.data, token: code.data, type: "email" });
  if (error) {
    if (error.status === 429) return tooMany(email.data);
    return { status: "error", message: "That code is wrong or has expired. Check it or ask for a new one.", email: email.data };
  }

  // redirect() throws, so it must stay outside any try/catch.
  redirect(safeNextPath(formData.get("next"), routes.account));
}

/** Signs out this browser only (other devices stay signed in). */
export async function signOut(): Promise<void> {
  const supabase = await getServerSupabase();
  await supabase?.auth.signOut({ scope: "local" });
  redirect(routes.home);
}
