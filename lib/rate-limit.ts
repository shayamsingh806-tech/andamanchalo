import "server-only";

import { getAdminSupabase } from "@/lib/supabase/admin";

export type RateLimitResult = { allowed: boolean; remaining: number; resetAt: Date };

// Per-instance fallback when the database limiter isn't available (local dev
// without a service key). Serverless instances don't share this map, so it's
// only a safety net, not the real limit.
const memory = new Map<string, { count: number; resetAt: number }>();

/**
 * In-memory limit for this server instance only. For cheap, high-volume
 * endpoints (autocomplete) where a database round trip per request would
 * cost more than the request itself.
 */
export function localRateLimit(key: string, max: number, windowSeconds: number): RateLimitResult {
  const now = Date.now();
  const entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    const resetAt = now + windowSeconds * 1000;
    memory.set(key, { count: 1, resetAt });
    if (memory.size > 5000) {
      for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
    }
    return { allowed: true, remaining: max - 1, resetAt: new Date(resetAt) };
  }
  entry.count += 1;
  return { allowed: entry.count <= max, remaining: Math.max(max - entry.count, 0), resetAt: new Date(entry.resetAt) };
}

/**
 * Fixed-window rate limit shared across instances via the `rate_limit_hit`
 * RPC (service role only). If the limiter itself fails we allow the request:
 * Supabase Auth and Postgres quotas still apply behind it, and locking every
 * user out because of a limiter outage would be worse.
 */
export async function rateLimit(key: string, max: number, windowSeconds: number): Promise<RateLimitResult> {
  const admin = getAdminSupabase();
  if (!admin) return localRateLimit(key, max, windowSeconds);

  const { data, error } = await admin
    .rpc("rate_limit_hit", { p_key: key, p_max: max, p_window_seconds: windowSeconds })
    .single();
  if (error || !data) {
    console.error("rate limiter unavailable", error?.message);
    return { allowed: true, remaining: max, resetAt: new Date(Date.now() + windowSeconds * 1000) };
  }
  return { allowed: data.allowed, remaining: data.remaining, resetAt: new Date(data.reset_at) };
}
