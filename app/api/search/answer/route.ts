import { z } from "zod";
import { localRateLimit } from "@/lib/rate-limit";
import { answerStream } from "@/lib/search/answer";
import { currentRequester } from "@/lib/search/requester";
import { verifyTicket } from "@/lib/search/ticket";

/**
 * POST /api/search/answer  { "ticket": "<signed ticket from the search page>" }
 *
 * Streams the AI answer card as NDJSON, one event per line:
 *   {"type":"sources","sources":[{"n":1,"title":"...","url":"/..."}]}
 *   {"type":"text","text":"Radhanagar Beach is ... [1]"}      (repeated)
 *   {"type":"done","status":"ok"}
 *
 * The ticket (lib/search/ticket.ts) names the query and the results the
 * visitor is looking at; the answer is built only from those pages. The
 * hourly AI quota is checked inside the stream, so an over-quota visitor
 * gets {"type":"done","status":"rate_limited"} rather than an error page.
 */

export const maxDuration = 30;

const MAX_BODY_BYTES = 8 * 1024;
const bodySchema = z.object({ ticket: z.string().min(16).max(4000) }).strict();

const error = (status: number, message: string) =>
  Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  // Browsers send Origin on POST; another site's page can't spend our visitors' quota.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return error(403, "Forbidden");

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return error(413, "Body too large");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return error(400, "Body must be JSON");
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return error(400, "Expected { ticket }");
  const ticket = verifyTicket(parsed.data.ticket);
  if (!ticket) return error(400, "Invalid or expired ticket");

  const who = await currentRequester();
  // Coarse flood guard per instance; the real AI limit is the hourly quota.
  if (!localRateLimit(`answer:${who.ipHash}`, 30, 60).allowed) return error(429, "Too many requests");

  return new Response(answerStream(ticket, who, request.signal), {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
