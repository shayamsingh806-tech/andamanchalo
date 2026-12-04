import { NextResponse, type NextRequest } from "next/server";
import { routes, safeNextPath } from "@/lib/routes";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * OAuth (Google) return URL. Exchanges the one-time PKCE code for a session
 * cookie, then sends the user to `next` (same-origin paths only).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"), routes.account);
  const code = searchParams.get("code");

  const supabase = await getServerSupabase();
  if (code && supabase) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, request.url));
    console.error("OAuth code exchange failed", error.status, error.code);
  }
  return NextResponse.redirect(new URL(`${routes.login}?error=oauth&next=${encodeURIComponent(next)}`, request.url));
}
