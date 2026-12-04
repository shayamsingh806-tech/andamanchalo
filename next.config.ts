import type { NextConfig } from "next";
import { isProductionDeployEnv, securityHeaders } from "./lib/security-headers";

/**
 * next/image may only optimise images from our own Supabase Storage public
 * buckets (media library). Everything else is rejected.
 */
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
const remotePatterns = supabaseUrl ? [new URL(`${supabaseUrl}/storage/v1/object/public/**`)] : [];

const nextConfig: NextConfig = {
  cacheComponents: true,
  images: { remotePatterns },
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    const rules = [{ source: "/:path*", headers: securityHeaders(process.env) }];
    if (!isProductionDeployEnv(process.env)) {
      rules.push({ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] });
    }
    return rules;
  },
};

export default nextConfig;
