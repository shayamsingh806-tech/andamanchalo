import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { serverEnv } from "@/lib/env.server";
import { FILTER_KEYS, type SearchFilters } from "./types";

/*
 * The answer card's request ticket. The search page signs the query and the
 * ids of the results it is showing; the answer route only accepts a valid
 * ticket. So the answer is built from exactly the results on screen (no
 * second retrieval), and nobody can get an answer cached for a popular
 * query from pages they picked.
 */

export const TICKET_TTL_MS = 60 * 60 * 1000;
export const MAX_SOURCES = 6;

const ticketSchema = z.object({
  /** Normalised query. */
  q: z.string().min(1).max(200),
  /** search_documents ids, best first. */
  ids: z.array(z.string().uuid()).max(MAX_SOURCES),
  /** The default reading of the query (no visitor filters): its answer may be cached and reused. */
  cacheable: z.boolean(),
  exp: z.number().int(),
});

export type AnswerTicket = z.infer<typeof ticketSchema>;

/**
 * Production signs with IP_HASH_SALT. Without it (local dev) a fixed,
 * public key is used, and answers are never written to the shared cache.
 */
const key = () => `answer-ticket\0${serverEnv.IP_HASH_SALT ?? "dev-only-not-secret"}`;

export const ticketsAreTrusted = (): boolean =>
  Boolean(serverEnv.IP_HASH_SALT) || process.env.NODE_ENV !== "production";

const sign = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url");

export function signTicket(ticket: Omit<AnswerTicket, "exp">, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ ...ticket, exp: now + TICKET_TTL_MS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifyTicket(token: string, now = Date.now()): AnswerTicket | null {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const parsed = ticketSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    if (!parsed.success || parsed.data.exp < now) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

/** A ticket's answer may be cached when the visitor kept the default reading of their query. */
export const isDefaultReading = (state: { explicit: SearchFilters; drop: readonly unknown[]; ai: boolean }): boolean =>
  state.ai && state.drop.length === 0 && FILTER_KEYS.every((key) => state.explicit[key] === undefined);
