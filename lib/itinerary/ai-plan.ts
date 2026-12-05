/**
 * Grounded AI planning: the prompt, the model's output schema and the
 * mapping from its short references back to database ids.
 *
 * The model sees only a numbered candidate list built from our published
 * content (P1… stops, T1… transfers, L1… places) and must answer with those
 * references. Anything it names that isn't on the list is dropped; its free
 * text passes through safeText(); the engine then decides times and checks
 * every rule. The model never decides times or feasibility.
 */
import { z } from "zod";
import { lookup, transferTitle, type PlannerCatalog, type PlannerPoi, type PlannerTransfer } from "./catalog";
import { diveBufferHours, poiDuration } from "./engine";
import { greedyPlan, listNames } from "./greedy";
import { excludedReason, poiScore } from "./interests";
import { safeText } from "./notes";
import { planStays, routePath, transferGraph } from "./routing";
import {
  BUDGET_LABELS,
  DAY_SLOTS,
  INTEREST_LABELS,
  NEED_LABELS,
  PACE_LABELS,
  TRAVELLER_LABELS,
  newId,
  type PlanDay,
  type PlanItem,
  type TripInputs,
  type TripPlan,
} from "./schema";

export const MAX_CANDIDATES = 80;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/* ---- what the model returns --------------------------------------------- */

export const aiStopSchema = z.object({
  ref: z.string().describe('A reference from the candidate lists, e.g. "P3" (a stop) or "T2" (a transfer).'),
  slot: z.enum(DAY_SLOTS),
  note: z
    .string()
    .describe("Optional tip, under 140 characters. Empty string if none. No prices, times, distances or phone numbers."),
});

export const aiDaySchema = z.object({
  day: z.number().int().describe("Day number, starting at 1."),
  stops: z.array(aiStopSchema).describe("In the order they happen."),
});

export const aiPlanSchema = z.object({
  title: z.string().describe("A short, friendly trip title, under 70 characters."),
  days: z.array(aiDaySchema),
  overview: z.string().describe("Two or three sentences on why this plan suits the traveller. No prices, times, distances or phone numbers."),
});

export type AiDay = z.infer<typeof aiDaySchema>;
export type AiPlan = z.infer<typeof aiPlanSchema>;

/* ---- candidate list ------------------------------------------------------- */

export interface Candidates {
  places: Map<string, string>; // ref -> place id
  pois: Map<string, PlannerPoi>; // ref -> poi
  transfers: Map<string, PlannerTransfer>; // ref -> route
  refOf: Map<string, string>; // any id -> ref
  gatewayId: string | null;
  /** Suggested island per day from the route planner (guidance for the model). */
  route: string[];
}

export function buildCandidates(inputs: TripInputs, catalog: PlannerCatalog): Candidates {
  const graph = transferGraph(catalog);
  const stays = planStays(catalog, inputs.placeIds, graph);
  const chosen = new Set(inputs.placeIds);

  // Places on the way between chosen places count too (a ferry may go via a hub).
  const allowed = new Set(chosen);
  const ordered = stays ? [...stays.stays.map((s) => s.id), ...stays.dayTrips.keys()] : [];
  for (const a of ordered) {
    for (const b of ordered) {
      for (const leg of routePath(graph, a, b, inputs.budgetLevel) ?? []) {
        allowed.add(leg.fromId);
        allowed.add(leg.toId);
      }
    }
  }

  const places = new Map<string, string>();
  const refOf = new Map<string, string>();
  catalog.places
    .filter((p) => allowed.has(p.id))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .forEach((p, i) => {
      places.set(`L${i + 1}`, p.id);
      refOf.set(p.id, `L${i + 1}`);
    });

  const pois = new Map<string, PlannerPoi>();
  catalog.pois
    .filter((p) => chosen.has(p.placeId) && excludedReason(p, inputs) === null)
    .sort((a, b) => poiScore(b, inputs) - poiScore(a, inputs) || a.name.localeCompare(b.name))
    .slice(0, MAX_CANDIDATES)
    .forEach((p, i) => {
      pois.set(`P${i + 1}`, p);
      refOf.set(p.id, `P${i + 1}`);
    });

  const transfers = new Map<string, PlannerTransfer>();
  catalog.transfers
    .filter((t) => allowed.has(t.fromId) && allowed.has(t.toId))
    .forEach((t, i) => {
      transfers.set(`T${i + 1}`, t);
      refOf.set(t.id, `T${i + 1}`);
    });

  const greedy = greedyPlan(inputs, catalog).plan;
  const route = greedyRoute(greedy, catalog);
  return { places, pois, transfers, refOf, gatewayId: stays?.gateway.id ?? null, route };
}

/** "Port Blair" / "Port Blair → Havelock Island" per day of a plan. */
function greedyRoute(plan: TripPlan, catalog: PlannerCatalog): string[] {
  const { place, poi, transfer } = lookup(catalog);
  let loc = plan.start_place_id;
  return plan.days.map((day) => {
    const visited: string[] = loc ? [loc] : [];
    for (const item of day.items) {
      if (item.type === "transfer") {
        const t = transfer.get(item.transfer_route_id);
        if (t) {
          visited.push(t.toId);
          loc = t.toId;
        }
      } else if (item.type === "poi" && !loc) {
        loc = poi.get(item.poi_id)?.placeId ?? null;
        if (loc) visited.push(loc);
      }
    }
    return visited
      .filter((id, i) => i === 0 || id !== visited[i - 1])
      .map((id) => place.get(id)?.name ?? "?")
      .join(" → ");
  });
}

/* ---- prompt ---------------------------------------------------------------- */

export const SYSTEM_PROMPT = `You plan day-by-day holiday itineraries for a travel guide website.

You may only use the candidate stops (P…), transfers (T…) and places (L…) listed in the request, referring to them by their reference. Never invent places, activities, prices, opening hours, ferry schedules, distances, durations or phone numbers. Our website shows verified times and prices separately; your notes must not contain any numbers for money, time, distance or phone numbers.

Rules:
- Return exactly the number of days asked for, numbered from 1.
- The traveller starts on day 1 at the starting place. A stop can only be visited while the traveller is at that stop's place. A transfer moves the traveller from its "from" place to its "to" place, so add one whenever the plan moves between places, in the slot it happens.
- End the trip back at the starting place. On longer trips, travel back the day before the last day; ferries can be delayed.
- Keep transfer days light: at most two other stops.
- Stops marked [dive] must not be on the last two days (no flying within 24 hours of diving).
- Stops marked [sunrise only] go first in the morning. Stops marked [sunset] go last in the afternoon or first in the evening.
- Respect closed days when the dates are known, and the traveller's pace, interests and needs.
- Use each stop at most once. It is fine to leave some candidates out or to keep a day light.
- Notes are optional practical tips (what to bring or wear, what to look out for), under 140 characters.`;

const yesNo = (v: boolean | null, yes: string, no: string) => (v === true ? yes : v === false ? no : null);

export function buildPrompt(inputs: TripInputs, catalog: PlannerCatalog, c: Candidates): string {
  const { place } = lookup(catalog);
  const lines: string[] = [];
  const gatewayRef = c.gatewayId ? c.refOf.get(c.gatewayId) : null;
  const when = inputs.startDate
    ? `starting ${inputs.startDate} (a ${WEEKDAYS[new Date(`${inputs.startDate}T00:00:00Z`).getUTCDay()]})`
    : inputs.month
      ? `in ${MONTHS[inputs.month - 1]}`
      : "dates not decided";

  lines.push("TRAVELLER");
  lines.push(`- ${inputs.days} day${inputs.days === 1 ? "" : "s"}, ${when}`);
  lines.push(`- ${inputs.adults} adult${inputs.adults === 1 ? "" : "s"}${inputs.children ? `, ${inputs.children} child${inputs.children === 1 ? "" : "ren"}` : ""}; ${TRAVELLER_LABELS[inputs.travellerType].toLowerCase()} trip`);
  lines.push(`- Pace: ${PACE_LABELS[inputs.pace].toLowerCase()} (relaxed: 2–3 stops a day, balanced: 3–4, packed: 5–6)`);
  if (inputs.budgetLevel) lines.push(`- Budget: ${BUDGET_LABELS[inputs.budgetLevel].toLowerCase()}`);
  if (inputs.interests.length) lines.push(`- Interests: ${inputs.interests.map((i) => INTEREST_LABELS[i]).join(", ")}`);
  if (inputs.needs.length) lines.push(`- Needs: ${inputs.needs.map((n) => NEED_LABELS[n]).join(", ")}`);
  if (inputs.query) lines.push(`- In their words: "${inputs.query.replace(/["\n]/g, " ").slice(0, 300)}"`);
  lines.push(`- Starting place: ${gatewayRef ?? "the first place listed"}`);

  lines.push("", "PLACES");
  for (const [ref, id] of c.places) lines.push(`${ref} | ${place.get(id)!.label}${inputs.placeIds.includes(id) ? "" : " (on the way only)"}`);

  lines.push("", "TRANSFERS (from → to)");
  for (const [ref, t] of c.transfers) {
    lines.push(`${ref} | ${transferTitle(t, place)} | ${c.refOf.get(t.fromId)} → ${c.refOf.get(t.toId)}`);
  }
  if (c.transfers.size === 0) lines.push("(none: stay at one place)");

  lines.push("", "STOPS");
  for (const [ref, p] of c.pois) {
    const flags = [
      p.kind,
      p.category.replace(/_/g, " "),
      p.bestTimes.length ? `best: ${p.bestTimes.join("/")}` : null,
      p.bestTimes.length > 0 && p.bestTimes.every((t) => t === "sunrise") ? "[sunrise only]" : null,
      p.bestTimes.includes("sunset") ? "[sunset]" : null,
      diveBufferHours(p) > 0 ? "[dive]" : null,
      poiDuration(p).verified ? `takes about ${Math.round(poiDuration(p).minutes / 30) / 2} h` : null,
      p.closedWeekdays.length ? `closed ${p.closedWeekdays.map((d) => WEEKDAYS[d]).join("/")}` : null,
      p.bestMonths.length ? `best months: ${p.bestMonths.map((m) => MONTHS[m - 1]!.slice(0, 3)).join(" ")}` : null,
      yesNo(p.kidFriendly, "good for kids", "not for young kids"),
      yesNo(p.elderlyFriendly, "easy for older travellers", "hard for older travellers"),
      p.tags.length ? `tags: ${p.tags.join(", ")}` : null,
    ].filter(Boolean);
    lines.push(`${ref} | ${p.name} | at ${c.refOf.get(p.placeId)} | ${flags.join("; ")}`);
    if (p.summary) lines.push(`   ${p.summary.slice(0, 200)}`);
  }

  if (c.route.length) {
    lines.push("", "SUGGESTED ROUTE (you may improve it)");
    c.route.forEach((r, i) => lines.push(`Day ${i + 1}: ${r}`));
  }
  lines.push("", `Plan ${inputs.days} day${inputs.days === 1 ? "" : "s"}.`);
  return lines.join("\n");
}

/* ---- mapping the answer back ---------------------------------------------- */

/** One generated day as a plan day: known refs only, notes made safe. */
export function toPlanDay(day: AiDay, c: Candidates, catalog: PlannerCatalog): PlanDay {
  const { place } = lookup(catalog);
  const items: PlanItem[] = [];
  for (const stop of day.stops.slice(0, 12)) {
    const ref = stop.ref.trim().toUpperCase();
    const notes = safeText(stop.note, 160) ?? undefined;
    const poi = c.pois.get(ref);
    if (poi) {
      items.push({ id: newId(), type: "poi", poi_id: poi.id, title: poi.name, slot: stop.slot, ...(notes ? { notes } : {}) });
      continue;
    }
    const t = c.transfers.get(ref);
    if (t) {
      items.push({ id: newId(), type: "transfer", transfer_route_id: t.id, title: transferTitle(t, place), slot: stop.slot, ...(notes ? { notes } : {}) });
    }
  }
  return { id: newId(), items };
}

/** The whole generated plan (before repair). */
export function toTripPlan(ai: AiPlan, days: PlanDay[], c: Candidates, inputs: TripInputs, catalog: PlannerCatalog): TripPlan {
  const chosen = catalog.places.filter((p) => inputs.placeIds.includes(p.id)).sort((a, b) => a.sortOrder - b.sortOrder);
  const fallbackTitle = `${inputs.days} days in ${listNames(chosen.map((p) => p.name))}`;
  const title = safeText(ai.title, 80) ?? fallbackTitle;
  const summary = safeText(ai.overview, 400) ?? undefined;
  return {
    v: 1,
    title: title.slice(0, 120),
    start_place_id: c.gatewayId,
    days: days.length > 0 ? days : [{ id: newId(), items: [] }],
    ...(summary ? { summary } : {}),
  };
}

/** Mock-provider answer: the quick planner's plan, expressed in refs. */
export function mockAiPlan(inputs: TripInputs, catalog: PlannerCatalog, c: Candidates): AiPlan {
  const { plan } = greedyPlan(inputs, catalog);
  return {
    title: plan.title,
    days: plan.days.map((day, i) => ({
      day: i + 1,
      stops: day.items.flatMap((item) => {
        const ref =
          item.type === "poi" ? c.refOf.get(item.poi_id) : item.type === "transfer" ? c.refOf.get(item.transfer_route_id) : undefined;
        return ref ? [{ ref, slot: item.slot, note: "" }] : [];
      }),
    })),
    overview: "A plan built from our own guide pages, balancing your interests with easy travel days.",
  };
}
