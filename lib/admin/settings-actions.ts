"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { CLARITY_ID_PATTERN, GA4_ID_PATTERN, WHATSAPP_NUMBER_PATTERN } from "@/lib/data/settings";
import { SETTINGS_TAG } from "@/lib/data/tags";
import { AI_CRAWLERS } from "@/lib/seo/robots";
import { dbError, fail, invalid, staff, type AdminResult } from "./action-kit";

/*
 * Site settings (spec §11), admins only. Each key has its own schema; the
 * public flag decides whether anonymous visitors may read the row (the
 * site's cached readers do).
 */

const blankToNull = (v: unknown) => (typeof v === "string" && !v.trim() ? null : typeof v === "string" ? v.trim() : v);
const perHour = z.coerce.number().int("Whole numbers only.").min(0, "0 or more.").max(1000, "At most 1,000.");
const limits = z.object({ guest_per_hour: perHour, user_per_hour: perHour }).strict();

const SETTINGS = {
  whatsapp: {
    public: true,
    schema: z
      .object({
        number: z.preprocess(blankToNull, z.string().regex(WHATSAPP_NUMBER_PATTERN, "Digits with the country code, like +91 98765 43210.").nullable()),
      })
      .strict(),
  },
  analytics: {
    public: true,
    schema: z
      .object({
        ga4_id: z.preprocess(blankToNull, z.string().regex(GA4_ID_PATTERN, "A GA4 measurement ID looks like G-XXXXXXXXXX.").nullable()),
        clarity_id: z.preprocess(blankToNull, z.string().regex(CLARITY_ID_PATTERN, "A Clarity project ID is 6 to 20 lowercase letters and digits.").nullable()),
      })
      .strict(),
  },
  ai_crawlers: {
    public: true,
    schema: z.object(Object.fromEntries(AI_CRAWLERS.map((c) => [c, z.boolean()])) as Record<(typeof AI_CRAWLERS)[number], z.ZodBoolean>).strict(),
  },
  /** Read by public.run_privacy_maintenance() (the daily maintenance job). */
  privacy: {
    public: false,
    schema: z
      .object({
        lead_retention_months: z.preprocess(
          (v) => (v === "" || v === null || v === undefined ? null : v),
          z.coerce.number().int("Whole months only.").min(1, "At least 1 month.").max(120, "At most 120 months (10 years).").nullable(),
        ),
      })
      .strict(),
  },
  search_limits: { public: false, schema: limits },
  itinerary_limits: { public: false, schema: limits },
} as const;

export type SettingKey = keyof typeof SETTINGS;

export async function saveSetting(key: unknown, value: unknown): Promise<AdminResult> {
  if (typeof key !== "string" || !(key in SETTINGS)) return fail("Unknown setting.");
  const setting = SETTINGS[key as SettingKey];
  const parsed = setting.schema.safeParse(value);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff([]);
  if (!ctx) return fail("Only admins can change settings.");
  const { error } = await ctx.supabase
    .from("site_settings")
    .upsert({ key, value: parsed.data, is_public: setting.public, updated_by: ctx.userId }, { onConflict: "key" });
  if (error) return dbError(error);
  updateTag(SETTINGS_TAG);
  return { ok: true };
}
