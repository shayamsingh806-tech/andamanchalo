import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { publicEnv } from "@/lib/env";
import { getStaticSupabase } from "@/lib/supabase/static";
import { DEFAULT_AI_CRAWLERS, parseAiCrawlers, type AiCrawlerSettings } from "@/lib/seo/robots";
import { SETTINGS_TAG } from "./tags";

/**
 * AI crawler toggles from site_settings (public row, readable by anon).
 * Cached; the admin settings screen revalidates SETTINGS_TAG on save.
 * A missing row or a failed read keeps the spec default (all allowed) rather
 * than failing the robots.txt build.
 */
export async function getAiCrawlerSettings(): Promise<AiCrawlerSettings> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return DEFAULT_AI_CRAWLERS;
  const { data, error } = await supabase.from("site_settings").select("value").eq("key", "ai_crawlers").maybeSingle();
  if (error) {
    console.error(`site_settings ai_crawlers: ${error.message}`);
    return DEFAULT_AI_CRAWLERS;
  }
  return parseAiCrawlers(data?.value);
}

/** Digits with an optional + and spaces, as people type them. */
export const WHATSAPP_NUMBER_PATTERN = /^\+?[0-9 ]{8,20}$/;

async function readPublicSetting(key: string): Promise<unknown> {
  const supabase = getStaticSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.from("site_settings").select("value").eq("key", key).maybeSingle();
  if (error) {
    console.error(`site_settings ${key}: ${error.message}`);
    return null;
  }
  return data?.value ?? null;
}

/**
 * The WhatsApp number for every "chat on WhatsApp" link: the one set in
 * /admin/settings, else NEXT_PUBLIC_WHATSAPP_NUMBER, else none (the links
 * are hidden). Cached; saving the setting revalidates SETTINGS_TAG.
 */
export async function getWhatsappNumber(): Promise<string | undefined> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("days");
  const value = (await readPublicSetting("whatsapp")) as { number?: unknown } | null;
  const stored = typeof value?.number === "string" && WHATSAPP_NUMBER_PATTERN.test(value.number) ? value.number : undefined;
  return stored ?? publicEnv.NEXT_PUBLIC_WHATSAPP_NUMBER;
}

export const GA4_ID_PATTERN = /^G-[A-Z0-9]{4,15}$/;
export const CLARITY_ID_PATTERN = /^[a-z0-9]{6,20}$/;

export interface AnalyticsSettings {
  ga4Id: string | null;
  clarityId: string | null;
}

/**
 * Analytics IDs from /admin/settings, else the NEXT_PUBLIC_* env values.
 * Read by the consent-gated analytics loader (Phase 7); nothing loads
 * before a visitor agrees.
 */
export async function getAnalyticsSettings(): Promise<AnalyticsSettings> {
  "use cache";
  cacheTag(SETTINGS_TAG);
  cacheLife("days");
  const value = (await readPublicSetting("analytics")) as { ga4_id?: unknown; clarity_id?: unknown } | null;
  const ga4 = typeof value?.ga4_id === "string" && GA4_ID_PATTERN.test(value.ga4_id) ? value.ga4_id : null;
  const clarity = typeof value?.clarity_id === "string" && CLARITY_ID_PATTERN.test(value.clarity_id) ? value.clarity_id : null;
  return { ga4Id: ga4 ?? publicEnv.NEXT_PUBLIC_GA4_ID ?? null, clarityId: clarity ?? publicEnv.NEXT_PUBLIC_CLARITY_ID ?? null };
}
