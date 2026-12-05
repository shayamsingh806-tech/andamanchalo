import "server-only";

import { features, serverEnv } from "@/lib/env.server";

/**
 * Cloudflare Turnstile check for public forms (quote requests). When no
 * secret key is configured the check is skipped and rate limits are the
 * only guard, which is fine for development but not for launch.
 */
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyTurnstile(token: string | null | undefined, ip?: string): Promise<boolean> {
  if (!features.turnstile) return true;
  if (!token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret: serverEnv.TURNSTILE_SECRET_KEY!, response: token });
  if (ip && ip !== "unknown") body.set("remoteip", ip);
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: unknown };
    return data.success === true;
  } catch (error) {
    console.error("turnstile verify failed", error);
    return false;
  }
}
