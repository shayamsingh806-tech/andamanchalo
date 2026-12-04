import "server-only";
import { cacheLife, cacheTag } from "next/cache";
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
