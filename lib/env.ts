import { z } from "zod";

/**
 * Public (browser-safe) environment variables.
 *
 * Next.js only inlines NEXT_PUBLIC_* values when they are referenced as
 * `process.env.NEXT_PUBLIC_X`, so every key is listed explicitly below.
 * Empty strings are treated as "not set" so a blank line in .env.local
 * switches a feature off instead of failing validation.
 */
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalString = z.preprocess(blank, z.string().optional());
const optionalUrl = z.preprocess(blank, z.url().optional());

const publicSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.preprocess(blank, z.url().default("http://localhost:3000")),
  NEXT_PUBLIC_DEFAULT_LOCALE: z.preprocess(blank, z.string().default("en-IN")),
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalString,
  NEXT_PUBLIC_WHATSAPP_NUMBER: z.preprocess(
    blank,
    z
      .string()
      .regex(/^\+?[0-9 ]{8,20}$/, "WhatsApp number must be digits, optionally with + and spaces")
      .optional(),
  ),
  /** Show "Continue with Google" only once the provider is set up in Supabase. */
  NEXT_PUBLIC_AUTH_GOOGLE: z.preprocess(blank, z.enum(["true", "false"]).default("false")),
  NEXT_PUBLIC_GA4_ID: optionalString,
  NEXT_PUBLIC_CLARITY_ID: optionalString,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalString,
  NEXT_PUBLIC_MAPS_PROVIDER: z.preprocess(blank, z.enum(["osm", "google"]).default("osm")),
  NEXT_PUBLIC_MAP_TILE_URL: z.preprocess(
    blank,
    z.string().default("https://tile.openstreetmap.org/{z}/{x}/{y}.png"),
  ),
  NEXT_PUBLIC_MAP_ATTRIBUTION: z.preprocess(blank, z.string().default("© OpenStreetMap contributors")),
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: optionalString,
});

export const publicEnv = publicSchema.parse({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_DEFAULT_LOCALE: process.env.NEXT_PUBLIC_DEFAULT_LOCALE,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_WHATSAPP_NUMBER: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER,
  NEXT_PUBLIC_AUTH_GOOGLE: process.env.NEXT_PUBLIC_AUTH_GOOGLE,
  NEXT_PUBLIC_GA4_ID: process.env.NEXT_PUBLIC_GA4_ID,
  NEXT_PUBLIC_CLARITY_ID: process.env.NEXT_PUBLIC_CLARITY_ID,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  NEXT_PUBLIC_MAPS_PROVIDER: process.env.NEXT_PUBLIC_MAPS_PROVIDER,
  NEXT_PUBLIC_MAP_TILE_URL: process.env.NEXT_PUBLIC_MAP_TILE_URL,
  NEXT_PUBLIC_MAP_ATTRIBUTION: process.env.NEXT_PUBLIC_MAP_ATTRIBUTION,
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
});

/** Site origin without a trailing slash, e.g. "https://www.example.com". */
export const siteUrl = publicEnv.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "");

/** True when both Supabase URL and anon/publishable key are configured. */
export const isSupabaseConfigured = Boolean(
  publicEnv.NEXT_PUBLIC_SUPABASE_URL && publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

/** Google sign-in is offered only when Supabase is configured and the flag is on. */
export const isGoogleAuthEnabled = isSupabaseConfigured && publicEnv.NEXT_PUBLIC_AUTH_GOOGLE === "true";
