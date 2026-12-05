import "server-only";
import { z } from "zod";
import { publicEnv } from "@/lib/env";
import { isProductionDeployEnv } from "@/lib/security-headers";

/**
 * Server-only environment variables. Importing this file from a Client
 * Component fails the build (via `server-only`), so secrets can't leak.
 * Every key is optional: a missing key turns its feature off.
 */
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalString = z.preprocess(blank, z.string().optional());

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  DATABASE_URL: optionalString, // scripts only (migrations/seed); never used by the web app

  AI_PROVIDER: z.preprocess(blank, z.enum(["anthropic", "mock"]).default("anthropic")),
  ANTHROPIC_API_KEY: optionalString,
  AI_MODEL: z.preprocess(blank, z.string().default("claude-opus-5-5")),
  AI_MODEL_FAST: optionalString,
  AI_TIMEOUT_MS: z.preprocess(blank, z.coerce.number().int().positive().default(4000)),

  EMBEDDINGS_PROVIDER: z.preprocess(blank, z.enum(["voyage", "openai", "mock"]).default("voyage")),
  EMBEDDINGS_API_KEY: optionalString,
  EMBEDDINGS_MODEL: optionalString,
  EMBEDDINGS_DIMENSIONS: z.preprocess(blank, z.coerce.number().int().positive().default(1024)),

  RESEND_API_KEY: optionalString,
  RESEND_FROM_EMAIL: optionalString,
  ADMIN_NOTIFY_EMAIL: z.preprocess(blank, z.email().optional()),

  GOOGLE_SITE_VERIFICATION: optionalString,
  TURNSTILE_SECRET_KEY: optionalString,
  IP_HASH_SALT: optionalString,
  UPSTASH_REDIS_REST_URL: optionalString,
  UPSTASH_REDIS_REST_TOKEN: optionalString,

  CRON_SECRET: optionalString,
  REVALIDATE_SECRET: optionalString,

  BOOKING_PROVIDER: z.preprocess(blank, z.enum(["mock", "tbo", "affiliate"]).default("mock")),
  TBO_API_URL: optionalString,
  TBO_USERNAME: optionalString,
  TBO_PASSWORD: optionalString,
});

export const serverEnv = serverSchema.parse(process.env);

/** Which optional integrations are switched on. */
export const features = {
  serviceRole: Boolean(serverEnv.SUPABASE_SERVICE_ROLE_KEY),
  ai: serverEnv.AI_PROVIDER === "mock" || Boolean(serverEnv.ANTHROPIC_API_KEY),
  embeddings: serverEnv.EMBEDDINGS_PROVIDER === "mock" || Boolean(serverEnv.EMBEDDINGS_API_KEY),
  email: Boolean(serverEnv.RESEND_API_KEY && serverEnv.RESEND_FROM_EMAIL),
  // Both halves: without the site key the browser shows no widget, so every
  // check would fail.
  turnstile: Boolean(serverEnv.TURNSTILE_SECRET_KEY && publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY),
  upstash: Boolean(serverEnv.UPSTASH_REDIS_REST_URL && serverEnv.UPSTASH_REDIS_REST_TOKEN),
} as const;

/**
 * True only for the live production deployment: Vercel's "production"
 * environment, Netlify's "production" context, or SITE_ENV=production on any
 * other host. Previews, branch deploys and local builds are noindex.
 */
export const isProductionDeploy = isProductionDeployEnv(process.env);
