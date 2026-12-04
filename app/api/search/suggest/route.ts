import { localRateLimit } from "@/lib/rate-limit";
import { getClientIp, privacyHash } from "@/lib/request";
import { popularSearches, suggest } from "@/lib/search/suggest";

/**
 * GET /api/search/suggest?q=hav    -> { suggestions: [{ title, url, type, kind }] }
 * GET /api/search/suggest           -> { popular: ["things to do in havelock island", ...] }
 *
 * Autocomplete for the search box: keyword-only and fast, no AI. Responses
 * are public and CDN-cached briefly; the per-IP limit only guards the origin.
 */

const MAX_Q = 60;

export async function GET(request: Request) {
  const limit = localRateLimit(`suggest:${privacyHash(await getClientIp())}`, 120, 60);
  if (!limit.allowed) {
    return Response.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": "30" } });
  }

  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, MAX_Q);
  if (!q.trim()) {
    return Response.json(
      { popular: await popularSearches() },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" } },
    );
  }
  return Response.json(
    { suggestions: await suggest(q) },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=600, stale-while-revalidate=3600" } },
  );
}
