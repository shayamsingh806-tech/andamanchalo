/*
 * Loads Google Analytics 4 and Microsoft Clarity, and removes their
 * cookies. Called only by the consent manager, and only after a visitor
 * accepted analytics; nothing here runs on page load by itself.
 *
 * No inline scripts: the gtag/clarity queue functions are defined here and
 * the vendor scripts are added as plain <script src> tags (allowed by the
 * CSP in lib/security-headers.ts).
 */

type Queue = ((...args: unknown[]) => void) & { q?: unknown[] };
type AnalyticsWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void; clarity?: Queue };

const loaded = new Set<string>();

function addScript(src: string) {
  const script = document.createElement("script");
  script.async = true;
  script.src = src;
  document.head.appendChild(script);
}

export function loadGa4(id: string) {
  if (loaded.has(`ga4:${id}`)) return;
  loaded.add(`ga4:${id}`);
  const w = window as AnalyticsWindow;
  w.dataLayer = w.dataLayer ?? [];
  w.gtag = function gtag() {
    // gtag.js expects the Arguments object itself, not an array.
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
  // Consent mode: analytics only, never advertising.
  w.gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  w.gtag("js", new Date());
  w.gtag("config", id, { allow_google_signals: false, allow_ad_personalization_signals: false });
  addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`);
}

export function loadClarity(id: string) {
  if (loaded.has(`clarity:${id}`)) return;
  loaded.add(`clarity:${id}`);
  const w = window as AnalyticsWindow;
  if (!w.clarity) {
    const queue: Queue = function clarity() {
      // Same queue shape as Microsoft's snippet.
      // eslint-disable-next-line prefer-rest-params
      (queue.q = queue.q ?? []).push(arguments);
    };
    w.clarity = queue;
  }
  w.clarity("consentv2", { ad_Storage: "denied", analytics_Storage: "granted" });
  addScript(`https://www.clarity.ms/tag/${encodeURIComponent(id)}`);
}

/** True once either script has been added to this page. */
export const analyticsLoaded = () => loaded.size > 0;

const ANALYTICS_COOKIE = /^(_ga(_.*)?|_gid|_gat.*|_clck|_clsk)$/;

/**
 * Deletes the analytics cookies this page can reach. Google sets them on the
 * site's registrable domain (".example.com"), so every parent domain of the
 * current host is tried.
 */
export function clearAnalyticsCookies() {
  const names = document.cookie
    .split(";")
    .map((c) => c.trim().split("=")[0]!)
    .filter((name) => ANALYTICS_COOKIE.test(name));
  const labels = location.hostname.split(".");
  const domains = [undefined, ...labels.slice(0, -1).map((_, i) => `.${labels.slice(i).join(".")}`)];
  for (const name of names) {
    for (const domain of domains) {
      document.cookie = `${name}=; Path=/; Max-Age=0${domain ? `; Domain=${domain}` : ""}`;
    }
  }
}
