import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests (spec Phase 8): real browser, production build.
 *
 *   npm run test:e2e                      build with mock AI, start on :3500, run
 *   E2E_BASE_URL=https://… npm run test:e2e   run against a server that is already up
 *
 * The test server never calls a paid service: AI and embeddings use the mock
 * providers, and email, Turnstile, analytics and Upstash are switched off.
 * It does use the Supabase project in .env.local (the dev project). Tests
 * that need a signed-in user create throwaway accounts with the service-role
 * key and delete them afterwards; without that key they skip themselves.
 * See README → "End-to-end tests".
 */

const PORT = Number(process.env.E2E_PORT ?? 3500);
const external = process.env.E2E_BASE_URL?.replace(/\/+$/, "");
const baseURL = external ?? `http://localhost:${PORT}`;

/** Overrides for the build and the server, on top of .env.local. */
const testServerEnv: Record<string, string> = {
  NEXT_PUBLIC_SITE_URL: baseURL,
  SITE_ENV: "",
  AI_PROVIDER: "mock",
  ANTHROPIC_API_KEY: "",
  EMBEDDINGS_PROVIDER: "mock",
  EMBEDDINGS_API_KEY: "",
  RESEND_API_KEY: "",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
  TURNSTILE_SECRET_KEY: "",
  NEXT_PUBLIC_GA4_ID: "",
  NEXT_PUBLIC_CLARITY_ID: "",
  UPSTASH_REDIS_REST_URL: "",
  UPSTASH_REDIS_REST_TOKEN: "",
  BOOKING_PROVIDER: "mock",
  NEXT_TELEMETRY_DISABLED: "1",
};

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  // Builds take a while; the flows themselves are quick.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: process.env.CI ? 1 : 2,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    // E2E_BROWSER_CHANNEL=chrome uses an installed Google Chrome instead of
    // Playwright's own Chromium (`npx playwright install chromium`).
    channel: process.env.E2E_BROWSER_CHANNEL || undefined,
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], channel: process.env.E2E_BROWSER_CHANNEL || undefined } }],
  webServer: external
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${PORT}`,
        url: baseURL,
        env: testServerEnv,
        timeout: 15 * 60_000,
        // Off by default so a server started some other way (with real AI
        // keys, say) is never picked up by mistake.
        reuseExistingServer: process.env.E2E_REUSE_SERVER === "1",
        stdout: "ignore",
        stderr: "pipe",
      },
});
