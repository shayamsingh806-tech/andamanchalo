import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, publicEnv } from "@/lib/env";

/** Paths that need a signed-in user. Role checks happen in the layouts. */
const PROTECTED_PREFIXES = ["/account", "/admin"];

/**
 * Refreshes the Supabase session cookie and does an *optimistic* sign-in
 * check for protected paths. Real authorisation happens again on the
 * server (layouts, actions, RLS); the proxy only saves a round trip.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!isSupabaseConfigured) {
    return withPrivateHeaders(response);
  }

  const supabase = createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL!,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
        },
      },
    },
  );

  // Must run before any response is produced so a refreshed token is written back.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  if (isProtected && !signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", pathname);
    const redirect = NextResponse.redirect(url);
    // keep any refreshed/cleared cookies on the redirect
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return withPrivateHeaders(redirect);
  }

  return withPrivateHeaders(response);
}

/** Auth and account responses must never be cached or indexed. */
function withPrivateHeaders(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate, max-age=0");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
