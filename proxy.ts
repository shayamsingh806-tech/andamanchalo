import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

/**
 * Next.js 16 Proxy (formerly middleware). Deliberately scoped to auth-related
 * paths only: public content pages never pass through here, so they stay
 * fully static and CDN-cached.
 */
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: ["/account/:path*", "/admin/:path*", "/auth/:path*", "/login"],
};
