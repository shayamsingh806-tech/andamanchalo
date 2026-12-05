import { localRateLimit } from "@/lib/rate-limit";
import { getReviewsPage } from "@/lib/reviews/data";
import { parseReviewQuery, parseTargetParam } from "@/lib/reviews/schema";
import { getClientIp, privacyHash } from "@/lib/request";

/**
 * GET /api/reviews?target=poi:<id>&sort=helpful&type=couple&rating=5&page=2
 *
 * Published reviews for the sortable list on place pages. Each distinct
 * query is cached on the server (getReviewsPage, tagged per target), so this
 * only reads the database when a review is approved, edited or voted on.
 */
export async function GET(request: Request) {
  const limit = localRateLimit(`reviews-api:${privacyHash(await getClientIp())}`, 120, 60);
  if (!limit.allowed) return Response.json({ error: "Too many requests" }, { status: 429 });

  const params = new URL(request.url).searchParams;
  const target = parseTargetParam(params.get("target"));
  if (!target) return Response.json({ error: "Unknown target" }, { status: 400 });

  const page = await getReviewsPage(target, parseReviewQuery(params));
  return Response.json(page, { headers: { "Cache-Control": "private, max-age=60" } });
}
