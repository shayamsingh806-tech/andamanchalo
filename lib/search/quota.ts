import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { SETTINGS_TAG } from "@/lib/data/tags";
import { rateLimit } from "@/lib/rate-limit";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Requester } from "./requester";

/**
 * Hourly AI search quotas (spec: e.g. 20/hour for guests). Configurable in
 * site_settings.search_limits ({"guest_per_hour": 20, "user_per_hour": 60});
 * a value of 0 turns AI off for that group. Over the limit, search keeps
 * working, keyword-only, and the answer card says why.
 */
export interface SearchLimits {
  guestPerHour: number;
  userPerHour: number;
}

export const DEFAULT_SEARCH_LIMITS: SearchLimits = { guestPerHour: 20, userPerHour: 60 };

const settingsSchema = z.object({
  guest_per_hour: z.number().int().min(0).max(10_000),
  user_per_hour: z.number().int().min(0).max(10_000),
});

export function parseSearchLimits(value: unknown): SearchLimits {
  const parsed = settingsSchema.safeParse(value);
  return parsed.success
    ? { guestPerHour: parsed.data.guest_per_hour, userPerHour: parsed.data.user_per_hour }
    : DEFAULT_SEARCH_LIMITS;
}

/** The setting is private (not readable by anon), so it is read with the service role. */
export async function getSearchLimits(): Promise<SearchLimits> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("hours");
  const admin = getAdminSupabase();
  if (!admin) return DEFAULT_SEARCH_LIMITS;
  const { data, error } = await admin.from("site_settings").select("value").eq("key", "search_limits").maybeSingle();
  if (error) {
    console.error(`site_settings search_limits: ${error.message}`);
    return DEFAULT_SEARCH_LIMITS;
  }
  return parseSearchLimits(data?.value);
}

/**
 * Count one AI-assisted step against the requester's hourly quota.
 * "search" covers query understanding and the query embedding; "answer" the
 * answer card. Each has its own bucket with the same limit, so "20 an hour"
 * means 20 searches, each with its answer.
 */
export async function takeAiQuota(kind: "search" | "answer", who: Requester): Promise<boolean> {
  const limits = await getSearchLimits();
  const max = who.userId ? limits.userPerHour : limits.guestPerHour;
  if (max <= 0) return false;
  const subject = who.userId ? `u:${who.userId}` : `ip:${who.ipHash}`;
  const result = await rateLimit(`ai-search:${kind}:${subject}`, max, 3600);
  return result.allowed;
}
