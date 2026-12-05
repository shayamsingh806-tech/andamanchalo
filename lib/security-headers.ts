/**
 * HTTP security headers, applied to every route from next.config.ts.
 *
 * CSP choice: public pages are statically prerendered and CDN-cached, and a
 * nonce-based CSP would force every page to render per request (Next.js docs,
 * "Static vs Dynamic Rendering with CSP"). So script-src allows
 * 'unsafe-inline' (needed for Next's inline RSC payload scripts) but no
 * other origins except the third parties that are configured, plus the
 * analytics origins (consent-gated, see below). All
 * other directives are strict: no plugins, no framing, no foreign forms or
 * base URIs. Revisit with hash-based CSP when it is stable in Next.js.
 *
 * Plain module (no "server-only"): it's imported by next.config.ts and tests.
 */

type Env = Record<string, string | undefined>;
type HeaderList = { key: string; value: string }[];

const originOf = (url: string | undefined): string | undefined => {
  if (!url) return undefined;
  try {
    // Tile URLs contain {z}/{x}/{y} placeholders; only the origin matters.
    return new URL(url.replace(/\{[a-z]\}/g, "0")).origin;
  } catch {
    return undefined;
  }
};

export function buildCsp(env: Env): string {
  const isDev = env.NODE_ENV === "development";
  const supabase = originOf(env.NEXT_PUBLIC_SUPABASE_URL);
  const tiles = originOf(env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png");

  const script = new Set(["'self'", "'unsafe-inline'"]);
  const connect = new Set(["'self'"]);
  const img = new Set(["'self'", "data:", "blob:"]);
  const frame = new Set<string>();

  if (isDev) script.add("'unsafe-eval'"); // React dev tooling only; never in production
  if (supabase) {
    connect.add(supabase).add(supabase.replace(/^http/, "ws"));
    img.add(supabase); // public storage buckets
  }
  if (tiles) img.add(tiles);
  if (env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) {
    script.add("https://challenges.cloudflare.com");
    frame.add("https://challenges.cloudflare.com");
  }
  // Analytics: always allowed, because admins can switch GA4 and Clarity on
  // in /admin/settings without a rebuild. Nothing loads from these origins
  // until a visitor accepts analytics cookies (components/consent), and
  // script-src already allows inline scripts, so listing them adds little.
  // Origins from Google's and Microsoft's CSP guidance.
  script.add("https://*.googletagmanager.com").add("https://www.clarity.ms").add("https://*.clarity.ms");
  connect
    .add("https://*.google-analytics.com")
    .add("https://*.analytics.google.com")
    .add("https://*.googletagmanager.com")
    .add("https://*.clarity.ms")
    .add("https://c.bing.com");
  img.add("https://*.google-analytics.com").add("https://*.googletagmanager.com").add("https://*.clarity.ms").add("https://c.bing.com");
  if (env.VERCEL_ENV === "preview") {
    // Vercel's preview toolbar
    script.add("https://vercel.live");
    connect.add("https://vercel.live").add("wss://ws-us3.pusher.com");
    img.add("https://vercel.live").add("https://vercel.com");
    frame.add("https://vercel.live");
  }

  const directives = [
    "default-src 'self'",
    `script-src ${[...script].join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${[...img].join(" ")}`,
    "font-src 'self'",
    `connect-src ${[...connect].join(" ")}`,
    `frame-src ${frame.size ? [...frame].join(" ") : "'none'"}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!isDev) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

export function securityHeaders(env: Env): HeaderList {
  const headers: HeaderList = [
    { key: "Content-Security-Policy", value: buildCsp(env) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), payment=(), usb=(), browsing-topics=(), geolocation=(self)",
    },
  ];
  if (env.NODE_ENV === "production") {
    headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" });
  }
  return headers;
}

/** Previews, branch deploys and local builds must never be indexed. */
export function isProductionDeployEnv(env: Env): boolean {
  return env.VERCEL_ENV === "production" || env.CONTEXT === "production" || env.SITE_ENV === "production";
}
