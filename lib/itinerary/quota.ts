import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { SETTINGS_TAG } from "@/lib/data/tags";
import { rateLimit } from "@/lib/rate-limit";
import type { Requester } from "@/lib/search/requester";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Hourly limits on AI-generated itineraries (each is one larger model call).
 * Configurable in site_settings.itinerary_limits
 * ({"guest_per_hour": 5, "user_per_hour": 20}); 0 turns AI plans off for that
 * group. Over the limit the builder still works: the quick planner makes the
 * plan instead.
 */
export interface ItineraryLimits {
  guestPerHour: number;
  userPerHour: number;
}

export const DEFAULT_ITINERARY_LIMITS: ItineraryLimits = { guestPerHour: 5, userPerHour: 20 };

const settingsSchema = z.object({
  guest_per_hour: z.number().int().min(0).max(10_000),
  user_per_hour: z.number().int().min(0).max(10_000),
});

export function parseItineraryLimits(value: unknown): ItineraryLimits {
  const parsed = settingsSchema.safeParse(value);
  return parsed.success
    ? { guestPerHour: parsed.data.guest_per_hour, userPerHour: parsed.data.user_per_hour }
    : DEFAULT_ITINERARY_LIMITS;
}

export async function getItineraryLimits(): Promise<ItineraryLimits> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("hours");
  const admin = getAdminSupabase();
  if (!admin) return DEFAULT_ITINERARY_LIMITS;
  const { data, error } = await admin.from("site_settings").select("value").eq("key", "itinerary_limits").maybeSingle();
  if (error) {
    console.error(`site_settings itinerary_limits: ${error.message}`);
    return DEFAULT_ITINERARY_LIMITS;
  }
  return parseItineraryLimits(data?.value);
}

export async function takeItineraryQuota(who: Requester): Promise<boolean> {
  const limits = await getItineraryLimits();
  const max = who.userId ? limits.userPerHour : limits.guestPerHour;
  if (max <= 0) return false;
  const subject = who.userId ? `u:${who.userId}` : `ip:${who.ipHash}`;
  return (await rateLimit(`ai-itinerary:${subject}`, max, 3600)).allowed;
}
