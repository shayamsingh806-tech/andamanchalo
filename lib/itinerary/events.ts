/**
 * The itinerary stream's events (NDJSON, one per line), shared by the route
 * (lib/itinerary/generate.ts) and the browser, which validates each line.
 *
 *   {"type":"start","mode":"ai","aiStatus":"ok"}
 *   {"type":"day","index":0,"day":{...}}            one per day, as each completes
 *   {"type":"done","plan":{...},"generatedBy":"ai","aiStatus":"ok","notices":[...]}
 */
import { z } from "zod";
import { MAX_TRIP_DAYS, planDaySchema, tripPlanSchema } from "./schema";

export type GenerateMode = "ai" | "quick";
/** ok: AI plan. off: AI not configured. rate_limited: hourly limit reached. failed: AI error or timeout. */
export type AiPlanStatus = "ok" | "off" | "rate_limited" | "failed";

const aiStatus = z.enum(["ok", "off", "rate_limited", "failed"]);

export const generateEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start"), mode: z.enum(["ai", "quick"]), aiStatus }),
  z.object({ type: z.literal("day"), index: z.number().int().min(0).max(MAX_TRIP_DAYS - 1), day: planDaySchema }),
  z.object({
    type: z.literal("done"),
    plan: tripPlanSchema,
    generatedBy: z.enum(["ai", "greedy"]),
    aiStatus,
    notices: z.array(z.string().max(500)).max(50),
  }),
]);

export type GenerateEvent = z.infer<typeof generateEventSchema>;

function parseLine(line: string): GenerateEvent | null {
  if (!line) return null;
  try {
    const event = generateEventSchema.safeParse(JSON.parse(line));
    return event.success ? event.data : null;
  } catch {
    return null; // not JSON
  }
}

/** Parse an NDJSON response body into validated events; bad lines are skipped. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<GenerateEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += value ? decoder.decode(value, { stream: true }) : decoder.decode();
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const event = parseLine(buffer.slice(0, newline).trim());
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf("\n");
      if (event) yield event;
    }
    if (done) break;
  }
  // The last line may arrive without a trailing newline.
  const last = parseLine(buffer.trim());
  if (last) yield last;
}
