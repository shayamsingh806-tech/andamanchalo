import type { MetadataRoute } from "next";
import { getAiCrawlerSettings } from "@/lib/data/settings";
import { siteUrl } from "@/lib/env";
import { robotsRules } from "@/lib/seo/robots";
import { isProductionDeployEnv } from "@/lib/security-headers";

/** robots.txt: prerendered, refreshed when the admin changes the AI crawler toggles. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  return robotsRules({
    production: isProductionDeployEnv(process.env),
    origin: siteUrl,
    aiCrawlers: await getAiCrawlerSettings(),
  });
}
