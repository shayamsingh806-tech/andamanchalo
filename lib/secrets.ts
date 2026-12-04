import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Constant-time check of an "Authorization: Bearer <secret>" header. Both
 * sides are hashed first so their lengths match and nothing leaks through
 * timing.
 */
export function hasBearerSecret(header: string | null, secret: string): boolean {
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return token.length > 0 && timingSafeEqual(digest(token), digest(secret));
}
