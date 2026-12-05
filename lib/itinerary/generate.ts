import "server-only";

import { getAiProvider } from "@/lib/ai/provider";
import type { Requester } from "@/lib/search/requester";
import { aiDaySchema, aiPlanSchema, buildCandidates, buildPrompt, mockAiPlan, SYSTEM_PROMPT, toPlanDay, toTripPlan } from "./ai-plan";
import type { PlannerCatalog } from "./catalog";
import type { AiPlanStatus, GenerateEvent } from "./events";
import { greedyPlan } from "./greedy";
import { JsonArrayStreamer } from "./json-stream";
import { takeItineraryQuota } from "./quota";
import { repairPlan } from "./repair";
import type { TripInputs } from "./schema";

/**
 * Itinerary generation as an NDJSON event stream (one JSON object per line):
 *
 *   {"type":"start","mode":"ai","aiStatus":"ok"}
 *   {"type":"day","index":0,"day":{...}}            one per day, as each completes
 *   {"type":"done","plan":{...},"generatedBy":"ai","aiStatus":"ok","notices":[...]}
 *
 * "done" carries the final plan after repair (repair.ts), which replaces the
 * streamed days. Without AI, over the hourly limit, or if the model fails or
 * times out, a second "start" with mode "quick" resets the stream and the
 * quick planner's plan follows: the traveller always gets a plan.
 */

/** Thinking comes before the first JSON token, so the first-token limit is generous. */
const FIRST_TOKEN_TIMEOUT_MS = 60_000;
const TOTAL_TIMEOUT_MS = 110_000;
const MAX_TOKENS = 16_000;

export function generateItineraryStream(
  inputs: TripInputs,
  catalog: PlannerCatalog,
  who: Requester,
  signal: AbortSignal,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: GenerateEvent) => {
        if (signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The visitor went away.
        }
      };
      try {
        await run(send, inputs, catalog, who, signal);
      } catch (error) {
        console.error("itinerary generation failed", error);
        quick(send, inputs, catalog, "failed");
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });
}

function quick(send: (e: GenerateEvent) => void, inputs: TripInputs, catalog: PlannerCatalog, aiStatus: AiPlanStatus) {
  send({ type: "start", mode: "quick", aiStatus });
  const { plan, notices } = greedyPlan(inputs, catalog);
  plan.days.forEach((day, index) => send({ type: "day", index, day }));
  send({ type: "done", plan, generatedBy: "greedy", aiStatus, notices });
}

async function run(
  send: (e: GenerateEvent) => void,
  inputs: TripInputs,
  catalog: PlannerCatalog,
  who: Requester,
  signal: AbortSignal,
): Promise<void> {
  const ai = getAiProvider();
  if (!ai) return quick(send, inputs, catalog, "off");
  const candidates = buildCandidates(inputs, catalog);
  if (candidates.pois.size === 0) return quick(send, inputs, catalog, "off");
  if (!(await takeItineraryQuota(who))) return quick(send, inputs, catalog, "rate_limited");

  send({ type: "start", mode: "ai", aiStatus: "ok" });
  const streamer = new JsonArrayStreamer("days");
  let streamed = 0;
  const stream = ai.streamJson({
    system: SYSTEM_PROMPT,
    prompt: buildPrompt(inputs, catalog, candidates),
    schema: aiPlanSchema,
    maxTokens: MAX_TOKENS,
    effort: "medium",
    firstTokenTimeoutMs: FIRST_TOKEN_TIMEOUT_MS,
    totalTimeoutMs: TOTAL_TIMEOUT_MS,
    signal,
    meta: { feature: "itinerary", userId: who.userId, ipHash: who.ipHash },
    mock: () => mockAiPlan(inputs, catalog, candidates),
  });

  let next = await stream.next();
  while (!next.done) {
    for (const element of streamer.push(next.value)) {
      const day = aiDaySchema.safeParse(element);
      if (!day.success || streamed >= inputs.days) continue;
      send({ type: "day", index: streamed, day: toPlanDay(day.data, candidates, catalog) });
      streamed += 1;
    }
    next = await stream.next();
  }
  const outcome = next.value;
  if (signal.aborted) return;
  if (outcome.status !== "ok" || !outcome.data) return quick(send, inputs, catalog, "failed");

  const days = outcome.data.days.slice(0, inputs.days).map((d) => toPlanDay(d, candidates, catalog));
  const draft = toTripPlan(outcome.data, days, candidates, inputs, catalog);
  const { plan, notices } = repairPlan(draft, inputs, catalog);
  send({ type: "done", plan, generatedBy: "ai", aiStatus: "ok", notices });
}
