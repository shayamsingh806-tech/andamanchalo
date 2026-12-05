import { getAnalyticsSettings } from "@/lib/data/settings";
import { ConsentManager } from "./consent-manager";

/** Cookie banner with the analytics IDs from Admin → Settings (or env). Cached with the settings. */
export async function CookieConsent() {
  const { ga4Id, clarityId } = await getAnalyticsSettings();
  return <ConsentManager ga4Id={ga4Id} clarityId={clarityId} />;
}
