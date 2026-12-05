import { z } from "zod";
import { getPlannerCatalog } from "@/lib/itinerary/catalog.server";
import { generateItineraryStream } from "@/lib/itinerary/generate";
import { tripInputsSchema } from "@/lib/itinerary/schema";
import { localRateLimit } from "@/lib/rate-limit";
import { currentRequester } from "@/lib/search/requester";

/**
 * POST /api/itinerary/generate  { "inputs": TripInputs }
 *
 * Streams a generated itinerary as NDJSON (event shapes in
 * lib/itinerary/generate.ts). The AI only sees published places and routes
 * from the planning catalog; the engine and repair step own times and
 * feasibility. Without AI, over the hourly limit or on any AI failure the
 * quick planner answers instead, so the visitor always gets a plan.
 */

// Thinking plus a 21-day plan can take a while; the AI call itself stops at 110 s.
export const maxDuration = 120;

const MAX_BODY_BYTES = 16 * 1024;
const bodySchema = z.object({ inputs: tripInputsSchema }).strict();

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
  if (!parsed.success) return error(400, "Invalid trip details");

  const who = await currentRequester();
  // Coarse flood guard per instance; the real AI limit is the hourly quota.
  if (!localRateLimit(`itinerary:${who.ipHash}`, 20, 60).allowed) return error(429, "Too many requests");

  const catalog = await getPlannerCatalog();
  const known = new Set(catalog.places.map((p) => p.id));
  const inputs = { ...parsed.data.inputs, placeIds: parsed.data.inputs.placeIds.filter((id) => known.has(id)) };
  if (inputs.placeIds.length === 0) return error(400, "Pick at least one place we cover");

  return new Response(generateItineraryStream(inputs, catalog, who, request.signal), {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
