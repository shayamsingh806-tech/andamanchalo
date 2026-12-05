import { describe, expect, it } from "vitest";
import { buildCsp, isProductionDeployEnv, securityHeaders } from "@/lib/security-headers";

const directive = (csp: string, name: string) =>
  csp
    .split("; ")
    .find((d) => d.startsWith(`${name} `))
    ?.slice(name.length + 1)
    .split(" ") ?? [];

describe("Content-Security-Policy", () => {
  it("is strict by default in production", () => {
    const csp = buildCsp({ NODE_ENV: "production" });
    // Own scripts plus the consent-gated analytics origins; no eval, nothing else.
    expect(directive(csp, "script-src")).toEqual(["'self'", "'unsafe-inline'", "https://*.googletagmanager.com", "https://www.clarity.ms", "https://*.clarity.ms"]);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(csp, "frame-src")).toEqual(["'none'"]);
    expect(directive(csp, "form-action")).toEqual(["'self'"]);
    expect(directive(csp, "base-uri")).toEqual(["'self'"]);
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("allows eval only in development", () => {
    const csp = buildCsp({ NODE_ENV: "development" });
    expect(directive(csp, "script-src")).toContain("'unsafe-eval'");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("adds Supabase (https + wss) and map tiles", () => {
    const csp = buildCsp({ NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" });
    expect(directive(csp, "connect-src")).toEqual(expect.arrayContaining(["'self'", "https://abc.supabase.co", "wss://abc.supabase.co"]));
    expect(directive(csp, "img-src")).toContain("https://abc.supabase.co");
    expect(directive(csp, "img-src")).toContain("https://tile.openstreetmap.org");
  });

  it("adds third parties only when configured", () => {
    const off = buildCsp({ NODE_ENV: "production" });
    expect(off).not.toMatch(/cloudflare|vercel\.live/);

    const on = buildCsp({
      NODE_ENV: "production",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "x",
      VERCEL_ENV: "preview",
    });
    expect(directive(on, "script-src")).toEqual(expect.arrayContaining(["https://challenges.cloudflare.com", "https://vercel.live"]));
    expect(directive(on, "frame-src")).toEqual(["https://challenges.cloudflare.com", "https://vercel.live"]);
  });

  it("always allows the analytics origins (IDs can be set in admin settings without a rebuild)", () => {
    const csp = buildCsp({ NODE_ENV: "production" });
    expect(directive(csp, "script-src")).toEqual(expect.arrayContaining(["https://*.googletagmanager.com", "https://www.clarity.ms"]));
    expect(directive(csp, "connect-src")).toEqual(expect.arrayContaining(["https://*.google-analytics.com", "https://*.clarity.ms"]));
  });

  it("ignores malformed URLs", () => {
    const csp = buildCsp({ NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "not a url", NEXT_PUBLIC_MAP_TILE_URL: "::" });
    expect(directive(csp, "connect-src")).not.toContain("not a url");
    expect(directive(csp, "img-src")).not.toContain("::");
  });
});

describe("securityHeaders", () => {
  const keys = (env: Record<string, string>) => securityHeaders(env).map((h) => h.key);

  it("sends HSTS only from production builds", () => {
    expect(keys({ NODE_ENV: "production" })).toContain("Strict-Transport-Security");
    expect(keys({ NODE_ENV: "development" })).not.toContain("Strict-Transport-Security");
  });

  it("always sends the baseline headers", () => {
    expect(keys({ NODE_ENV: "development" })).toEqual(
      expect.arrayContaining([
        "Content-Security-Policy",
        "X-Content-Type-Options",
        "X-Frame-Options",
        "Referrer-Policy",
        "Permissions-Policy",
      ]),
    );
  });
});

describe("isProductionDeployEnv", () => {
  it.each([
    [{ VERCEL_ENV: "production" }, true],
    [{ CONTEXT: "production" }, true],
    [{ SITE_ENV: "production" }, true],
    [{ VERCEL_ENV: "preview" }, false],
    [{ CONTEXT: "deploy-preview" }, false],
    [{ NODE_ENV: "production" }, false],
    [{}, false],
  ])("%j → %s", (env, expected) => {
    expect(isProductionDeployEnv(env)).toBe(expected);
  });
});
