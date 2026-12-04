import "server-only";

import { io } from "next/cache";
import { headers } from "next/headers";
import { getSessionUser } from "@/lib/auth/session";
import { getClientIp, privacyHash } from "@/lib/request";

/** Who is searching, without storing who they are. */
export interface Requester {
  /** Signed-in user (higher AI quota), else null. */
  userId: string | null;
  /** Keyed hash of the IP: guest rate limits and ai_requests. */
  ipHash: string;
  /**
   * Keyed hash of the day + IP + user agent for search_logs: groups one
   * visitor's searches within a day, can't be linked across days or back to
   * an IP without the secret salt.
   */
  sessionHash: string;
}

/** Reads cookies and headers: call inside a request (page under <Suspense>, route handler). */
export async function currentRequester(): Promise<Requester> {
  const [user, ip, h] = await Promise.all([getSessionUser(), getClientIp(), headers()]);
  // The current day belongs to this request, never to a prerendered shell.
  await io();
  const day = new Date().toISOString().slice(0, 10);
  const ua = (h.get("user-agent") ?? "").slice(0, 300);
  return {
    userId: user?.id ?? null,
    ipHash: privacyHash(`ip:${ip}`),
    sessionHash: privacyHash(`search-session:${day}:${ip}:${ua}`),
  };
}
