import "server-only";

import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { serverEnv } from "@/lib/env.server";

/**
 * Best-effort client IP. Vercel and Netlify both set x-forwarded-for with the
 * real client first; Netlify also sets x-nf-client-connection-ip. Only used
 * for rate limiting and abuse hashes, never stored raw.
 */
export async function getClientIp(): Promise<string> {
  const h = await headers();
  const candidates = [
    h.get("x-nf-client-connection-ip"),
    h.get("x-real-ip"),
    h.get("x-forwarded-for")?.split(",")[0],
  ];
  for (const value of candidates) {
    const ip = value?.trim();
    if (ip && ip.length <= 64) return ip;
  }
  return "unknown";
}

/**
 * Keyed hash (HMAC-SHA256) so IPs, user agents and emails can be compared
 * without storing them. Without IP_HASH_SALT (local dev) a fixed key is used;
 * production must set the salt.
 */
let warned = false;

export function privacyHash(value: string): string {
  if (!serverEnv.IP_HASH_SALT && process.env.NODE_ENV === "production" && !warned) {
    warned = true;
    console.warn("IP_HASH_SALT is not set: abuse hashes use a public fallback key. Set it in production.");
  }
  const key = serverEnv.IP_HASH_SALT ?? "dev-only-not-secret";
  return createHmac("sha256", key).update(value).digest("hex").slice(0, 32);
}
