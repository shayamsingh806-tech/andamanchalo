/**
 * robots.txt rules (spec §6). Search engines are always allowed; each AI
 * crawler is allowed or blocked by the admin setting `ai_crawlers`
 * (default: allowed). Anything but the live production deployment blocks
 * every crawler, matching the noindex header those deployments send.
 */
import type { MetadataRoute } from "next";
import { z } from "zod";

/** The AI crawlers named in the spec, in the order the admin screen lists them. */
export const AI_CRAWLERS = ["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"] as const;

export const SEARCH_ENGINES = ["Googlebot", "Bingbot"] as const;

/**
 * Never crawled: signed-in areas, auth callbacks, APIs, shared personal trips,
 * and query-string variants of the search and builder pages (endless URL
 * combinations with no content of their own).
 */
export const PRIVATE_PATHS = ["/admin", "/account", "/auth/", "/login", "/api/", "/trip/", "/search?", "/itinerary-builder?"];

/**
 * Crawler toggles as stored in site_settings: { "GPTBot": true, ... }.
 * Names are restricted to user-agent token characters so a stored value can
 * never inject extra lines into robots.txt.
 */
export const aiCrawlerSettingsSchema = z.record(z.string().regex(/^[A-Za-z0-9._-]{1,64}$/), z.boolean());
export type AiCrawlerSettings = z.infer<typeof aiCrawlerSettingsSchema>;

/** Spec default: every listed AI crawler allowed. */
export const DEFAULT_AI_CRAWLERS: AiCrawlerSettings = Object.fromEntries(AI_CRAWLERS.map((name) => [name, true]));

/** Stored value merged over the defaults; an invalid value falls back to the defaults. */
export function parseAiCrawlers(value: unknown): AiCrawlerSettings {
  const parsed = aiCrawlerSettingsSchema.safeParse(value);
  return { ...DEFAULT_AI_CRAWLERS, ...(parsed.success ? parsed.data : {}) };
}

export function robotsRules({
  production,
  origin,
  aiCrawlers,
}: {
  production: boolean;
  origin: string;
  aiCrawlers: AiCrawlerSettings;
}): MetadataRoute.Robots {
  if (!production) return { rules: { userAgent: "*", disallow: "/" } };

  const names = Object.keys(aiCrawlers).sort();
  const allowedAi = names.filter((n) => aiCrawlers[n]);
  const blockedAi = names.filter((n) => !aiCrawlers[n]);
  // A crawler that matches a named group ignores the "*" group, so every
  // allowing group repeats the private paths.
  const allow = (userAgent: string | string[]) => ({ userAgent, allow: "/", disallow: PRIVATE_PATHS });

  return {
    rules: [
      allow("*"),
      allow([...SEARCH_ENGINES]),
      ...(allowedAi.length > 0 ? [allow(allowedAi)] : []),
      ...(blockedAi.length > 0 ? [{ userAgent: blockedAi, disallow: "/" }] : []),
    ],
    sitemap: `${origin.replace(/\/+$/, "")}/sitemap.xml`,
  };
}
