import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { REVALIDATE_TAG_PATTERN } from "@/lib/data/tags";
import { serverEnv } from "@/lib/env.server";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp, privacyHash } from "@/lib/request";

/**
 * POST /api/revalidate: refresh cached content after a change made outside
 * the admin panel (e.g. a database webhook or a script).
 *
 *   Authorization: Bearer <REVALIDATE_SECRET>
 *   { "tags": ["content-index", "guide:<uuid>"] }
 *
 * Only known tag shapes are accepted (REVALIDATE_TAG_PATTERN). Uses the "max"
 * profile: the next visit gets the old page while the new one is built, then
 * everyone gets the new one. The admin panel uses updateTag instead, which
 * refreshes at once. Without REVALIDATE_SECRET the endpoint does not exist.
 */

const MAX_BODY_BYTES = 8 * 1024;

const bodySchema = z
  .object({ tags: z.array(z.string().regex(REVALIDATE_TAG_PATTERN)).min(1).max(50) })
  .strict();

/** Constant-time check: both sides are hashed first so their lengths match. */
function hasSecret(header: string | null, secret: string): boolean {
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return token.length > 0 && timingSafeEqual(digest(token), digest(secret));
}

const error = (status: number, message: string, headers?: HeadersInit) =>
  Response.json({ error: message }, { status, headers });

export async function POST(request: Request) {
  const secret = serverEnv.REVALIDATE_SECRET;
  if (!secret) return error(404, "Not found");

  // Limit attempts per client before checking the secret, so it cannot be guessed quickly.
  const limit = await rateLimit(`revalidate:${privacyHash(await getClientIp())}`, 30, 60);
  if (!limit.allowed) {
    const wait = Math.max(1, Math.ceil((limit.resetAt.getTime() - Date.now()) / 1000));
    return error(429, "Too many requests", { "Retry-After": String(wait) });
  }

  if (!hasSecret(request.headers.get("authorization"), secret)) return error(401, "Unauthorized");

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return error(413, "Body too large");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return error(400, "Body must be JSON");
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return error(400, "Expected { tags: string[] } with known tag names");

  const tags = [...new Set(parsed.data.tags)];
  for (const tag of tags) revalidateTag(tag, "max");
  return Response.json({ revalidated: tags });
}
