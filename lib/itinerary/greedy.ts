/**
 * The quick planner: a deterministic day-by-day plan with no AI. It is what
 * travellers get when AI is off, over its hourly limit or fails, and the
 * starting point for "plan it for me" without an AI call.
 *
 * Strategy: order the chosen places into a route (routing.ts), give each
 * stay days in proportion to how much there is to do, turn small islands
 * reached from a hub into day trips, then fill each day's morning,
 * afternoon and evening with the best-scoring stops for that time of day.
 * Rules the engine checks are respected up front: light arrival, ferry and
 * departure days, sunrise and sunset spots in place, and no diving close to
 * the flight home.
 */
import { lookup, transferTitle, type PlannerCatalog, type PlannerPoi, type PlannerTemplate, type PlannerTransfer } from "./catalog";
import {
  ASSUMED_FLIGHT_MIN,
  CUSTOM_ALLOWANCE,
  DAY_CAPACITY,
  DAY_STOPS,
  FERRY_MODES,
  SLOT_END,
  SLOT_START,
  TRAVEL_ALLOWANCE,
  diveBufferHours,
  poiDuration,
  transferDuration,
} from "./engine";
import { excludedReason, poiScore } from "./interests";
import { planStays, routePath, transferGraph } from "./routing";
import { newId, type DaySlot, type PlanDay, type PlanItem, type TripInputs, type TripPlan } from "./schema";

export interface PlanResult {
  plan: TripPlan;
  /** Things the traveller should know about choices made (left-out places, rules applied). */
  notices: string[];
}

const SLOT_FACTOR = { relaxed: 0.75, balanced: 1, packed: 1.15 } as const;

/** "Port Blair, Havelock Island and Neil Island" */
export function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Slots a POI suits, best first. */
function preferredSlots(poi: PlannerPoi): DaySlot[] {
  const t = new Set(poi.bestTimes);
  const slots: DaySlot[] = [];
  if (t.has("sunrise") || t.has("morning")) slots.push("morning");
  if (t.has("afternoon") || t.has("sunset")) slots.push("afternoon");
  if (t.has("evening") || t.has("night")) slots.push("evening");
  return slots.length > 0 ? slots : ["morning", "afternoon"];
}

const isSunrise = (p: PlannerPoi) => p.bestTimes.length > 0 && p.bestTimes.every((t) => t === "sunrise");
const isSunset = (p: PlannerPoi) => p.bestTimes.includes("sunset") && p.bestTimes.every((t) => t === "sunset" || t === "evening");

const poiItem = (poi: PlannerPoi, slot: DaySlot): PlanItem => ({ id: newId(), type: "poi", poi_id: poi.id, title: poi.name, slot });
const custom = (title: string, slot: DaySlot, notes?: string): PlanItem => ({
  id: newId(),
  type: "custom",
  title,
  slot,
  ...(notes ? { notes } : {}),
});

export function greedyPlan(inputs: TripInputs, catalog: PlannerCatalog, title?: string): PlanResult {
  const notices: string[] = [];
  const { place } = lookup(catalog);
  const graph = transferGraph(catalog);
  const stayPlan = planStays(catalog, inputs.placeIds, graph);
  const D = inputs.days;
  if (!stayPlan) {
    return { plan: blankPlan(inputs, catalog, title), notices: ["Pick at least one place to visit."] };
  }
  const { gateway } = stayPlan;
  for (const p of stayPlan.unreachable) notices.push(`We couldn't find a published route to ${p.name}, so it isn't in this plan.`);

  // Candidates, best first, per place.
  const byPlace = new Map<string, PlannerPoi[]>();
  const chosen = new Set(inputs.placeIds);
  for (const poi of catalog.pois) {
    if (!chosen.has(poi.placeId)) continue;
    const reason = excludedReason(poi, inputs);
    if (reason) {
      notices.push(`We left out ${poi.name} because ${reason}.`);
      continue;
    }
    byPlace.set(poi.placeId, [...(byPlace.get(poi.placeId) ?? []), poi]);
  }
  for (const list of byPlace.values()) {
    list.sort((a, b) => poiScore(b, inputs) - poiScore(a, inputs) || a.name.localeCompare(b.name));
  }
  const placeWeight = (id: string) => (byPlace.get(id) ?? []).slice(0, 4).reduce((n, p) => n + poiScore(p, inputs), 0);

  /* ---- how many days where ---- */
  const stays = [...stayPlan.stays];
  let dayTrips = [...stayPlan.dayTrips.entries()].sort((a, b) => placeWeight(b[0]) - placeWeight(a[0]));
  let returnDay = stays.length > 1 && D >= stays.length + 1 ? 1 : 0;
  const available = () => D - returnDay;
  while (stays.length + dayTrips.length > available() && dayTrips.length > 0) {
    const [dropped] = dayTrips.splice(-1, 1);
    notices.push(`${place.get(dropped![0])!.name} didn't fit in ${D} day${D === 1 ? "" : "s"}. Add a day to include it.`);
  }
  // The last day is for getting home, so a second stay needs a day of its own before it.
  while (stays.length > Math.max(1, Math.min(available(), D - 1))) {
    const dropped = stays.pop()!;
    dayTrips = dayTrips.filter(([, hub]) => hub !== dropped.id);
    notices.push(`${dropped.name} didn't fit in ${D} day${D === 1 ? "" : "s"}. Add a day to include it.`);
    if (stays.length === 1) returnDay = 0;
  }
  if (stays.length === 1) returnDay = 0;

  const alloc = new Map(stays.map((s) => [s.id, 1 + dayTrips.filter(([, hub]) => hub === s.id).length]));
  let extra = available() - [...alloc.values()].reduce((a, b) => a + b, 0);
  // Two days at the last island lets the ferry back run the afternoon before the flight.
  const lastStay = stays.at(-1)!;
  if (returnDay && stays.length > 1 && extra > 0 && alloc.get(lastStay.id) === 1) {
    alloc.set(lastStay.id, 2);
    extra -= 1;
  }
  while (extra > 0) {
    let best = stays[0]!.id;
    let bestRatio = -1;
    for (const s of stays) {
      const ratio = (byPlace.get(s.id)?.length ?? 0) / alloc.get(s.id)!;
      if (ratio > bestRatio) {
        best = s.id;
        bestRatio = ratio;
      }
    }
    alloc.set(best, alloc.get(best)! + 1);
    extra -= 1;
  }

  // Day bases in order; day trips go on a stay's later days where possible.
  const bases: Array<{ base: string; dayTrip: string | null }> = [];
  for (const s of stays) {
    const n = alloc.get(s.id)!;
    const trips = dayTrips.filter(([, hub]) => hub === s.id).map(([trip]) => trip);
    const startIndex = bases.length;
    for (let i = 0; i < n; i++) bases.push({ base: s.id, dayTrip: null });
    // Not on the arrival day or the first day after a transfer, when there's room.
    // ...and not on the departure day.
    const slots = Array.from({ length: n }, (_, i) => startIndex + i);
    const order = [...slots.slice(1), slots[0]!].sort((a, b) => Number(a === D - 1) - Number(b === D - 1));
    trips.forEach((trip, i) => {
      const at = order[i];
      if (at !== undefined) bases[at]!.dayTrip = trip;
    });
  }
  if (returnDay) bases.push({ base: gateway.id, dayTrip: null });

  /* ---- fill each day ---- */
  const used = new Set<string>();
  const skippedForFlight = new Set<string>();
  const days: PlanDay[] = [];
  const factor = SLOT_FACTOR[inputs.pace];
  let loc = gateway.id;

  const transfersTo = (from: string, to: string): PlannerTransfer[] => routePath(graph, from, to, inputs.budgetLevel) ?? [];
  const transferItems = (path: PlannerTransfer[], slot: DaySlot): PlanItem[] =>
    path.map((t) => ({ id: newId(), type: "transfer", transfer_route_id: t.id, title: transferTitle(t, place), slot }));

  bases.forEach(({ base, dayTrip }, i) => {
    const isFirst = i === 0;
    const isLast = i === D - 1 && D > 1;
    const head: PlanItem[] = [];
    const morningTransfers: PlanItem[] = [];
    const tailTransfers: PlanItem[] = [];
    const slotUse: Record<DaySlot, number> = { morning: 0, afternoon: 0, evening: 0 };
    const picked: Record<DaySlot, PlannerPoi[]> = { morning: [], afternoon: [], evening: [] };

    // The day's load, counted the way the engine counts it, so a quick plan
    // never trips its own "packed" or "busy ferry day" warnings.
    const capacity = DAY_CAPACITY[inputs.pace];
    let load = 0;
    let stopLoad = 0;
    let ferry = false;
    const addTransfers = (path: PlannerTransfer[], slot: DaySlot, into: PlanItem[]) => {
      for (const t of path) {
        load += transferDuration(t).minutes + t.bufferMinutes;
        if (FERRY_MODES.has(t.mode)) ferry = true;
      }
      into.push(...transferItems(path, slot));
    };

    if (isFirst) {
      head.push(custom(`Arrive in ${place.get(gateway.id)!.name}`, "morning", "Check in and rest after your journey."));
      load += CUSTOM_ALLOWANCE;
    }
    if (loc !== base) {
      const path = transfersTo(loc, base);
      addTransfers(path, "morning", morningTransfers);
      if (path.length > 0) loc = base;
    }
    const arrivedByTransfer = morningTransfers.length > 0;

    // Head back to the gateway the afternoon before a departure day when the
    // trip is long enough (not on a day that already started with a ferry).
    const nextBase = bases[i + 1]?.base;
    const returningToday =
      nextBase === gateway.id && base !== gateway.id && i + 1 === D - 1 && D >= 4 && !arrivedByTransfer;

    // Plan the day's other transfers first, so the stops fit around them.
    let eveningPlace = base;
    if (returningToday) {
      const path = transfersTo(base, gateway.id);
      addTransfers(path, "afternoon", tailTransfers);
      if (path.length > 0) {
        loc = gateway.id;
        eveningPlace = gateway.id;
      }
    } else if (isLast && loc !== gateway.id && !returnDay) {
      const path = transfersTo(loc, gateway.id);
      addTransfers(path, "afternoon", tailTransfers);
      if (path.length > 0) loc = gateway.id;
    }

    // Ferry days stay light (the engine warns otherwise).
    const transferDay = arrivedByTransfer || returningToday;
    const stopBudget = (extraTransfers: number) =>
      Math.max(1, DAY_STOPS[inputs.pace] - (transferDay ? 2 : 0) - (isFirst ? 1 : 0) - (isLast ? 2 : 0) - extraTransfers);
    let stopsLeft = stopBudget(0);
    const take = (placeId: string, slots: DaySlot[]) => {
      for (const poi of byPlace.get(placeId) ?? []) {
        if (stopsLeft <= 0) return;
        if (used.has(poi.id)) continue;
        const minutes = poiDuration(poi).minutes + TRAVEL_ALLOWANCE;
        const buffer = diveBufferHours(poi);
        let tooCloseToFlight = false;
        const fits = (slot: DaySlot) => {
          if (buffer > 0 && (D - 1 - i) * 24 + (ASSUMED_FLIGHT_MIN - SLOT_END[slot]) / 60 < buffer) {
            tooCloseToFlight = true;
            return false;
          }
          if (isSunrise(poi) && (slot !== "morning" || picked.morning.some(isSunrise) || morningTransfers.length > 0)) return false;
          if (isSunset(poi) && picked[slot].some(isSunset)) return false;
          const cap = (SLOT_END[slot] - SLOT_START[slot]) * factor;
          return slotUse[slot] === 0 || slotUse[slot] + minutes <= cap;
        };
        // Best times first. When those are full, another daytime slot will do,
        // except for stops that are about sunrise or sunset.
        const preferred = preferredSlots(poi).filter((s) => slots.includes(s));
        const fallback =
          isSunrise(poi) || isSunset(poi) ? [] : slots.filter((s) => s !== "evening" && !preferred.includes(s));
        const slot = [...preferred, ...fallback].find(fits);
        if (!slot) {
          if (tooCloseToFlight) skippedForFlight.add(poi.name);
          continue;
        }
        if (load + minutes > capacity) continue;
        if (ferry && stopLoad + minutes > capacity * 0.5) continue;
        slotUse[slot] += minutes;
        load += minutes;
        stopLoad += minutes;
        picked[slot].push(poi);
        used.add(poi.id);
        skippedForFlight.delete(poi.name);
        stopsLeft -= 1;
      }
    };
    const fillBase = () => {
      const slots: DaySlot[] = isLast || returningToday
        ? ["morning"]
        : arrivedByTransfer
          ? ["afternoon", "evening"]
          : ["morning", "afternoon", "evening"];
      take(base, slots);
      if (returningToday && eveningPlace !== base) take(eveningPlace, ["evening"]);
    };

    const dayTripThere: PlanItem[] = [];
    const dayTripBack: PlanItem[] = [];
    if (dayTrip) {
      const before = { load, ferry };
      const there = transfersTo(base, dayTrip);
      addTransfers(there, "morning", dayTripThere);
      addTransfers(transfersTo(dayTrip, base), "afternoon", dayTripBack);
      stopsLeft = stopBudget(there.length);
      take(dayTrip, ["morning", "afternoon"]);
      if (picked.morning.length + picked.afternoon.length > 0) {
        take(base, ["evening"]);
      } else {
        // Nothing fits on the island today: no point in the boat ride.
        dayTripThere.length = 0;
        dayTripBack.length = 0;
        load = before.load;
        ferry = before.ferry;
        stopsLeft = stopBudget(0);
        notices.push(`A day trip to ${place.get(dayTrip)!.name} didn't fit. Add a day to include it.`);
        fillBase();
      }
    } else {
      fillBase();
    }

    const tail: PlanItem[] = [...dayTripBack, ...tailTransfers];
    if (isLast) tail.push(custom("Departure day", "afternoon", "Allow plenty of time for the journey home."));

    const sortSlot = (list: PlannerPoi[]) =>
      [...list].sort((a, b) => Number(isSunset(a)) - Number(isSunset(b)) || Number(isSunrise(b)) - Number(isSunrise(a)));
    const items: PlanItem[] = [
      ...head,
      ...sortSlot(picked.morning).filter(isSunrise).map((p) => poiItem(p, "morning")),
      ...morningTransfers,
      ...dayTripThere,
      ...sortSlot(picked.morning).filter((p) => !isSunrise(p)).map((p) => poiItem(p, "morning")),
      ...sortSlot(picked.afternoon).map((p) => poiItem(p, "afternoon")),
      ...tail.filter((t) => t.type === "transfer"),
      ...sortSlot(picked.evening).map((p) => poiItem(p, "evening")),
      ...tail.filter((t) => t.type === "custom"),
    ];
    days.push({ id: newId(), items });
  });

  // Fewer bases than days only when places were dropped: pad with free days.
  while (days.length < D) days.push({ id: newId(), items: [custom("Free day", "morning", "Time to rest or revisit a favourite spot.")] });

  if (skippedForFlight.size > 0) {
    notices.push(`We kept ${listNames([...skippedForFlight])} away from the end of your trip: don't fly within 24 hours of diving.`);
  }

  const names = stays.map((s) => s.name);
  return {
    plan: {
      v: 1,
      title: title ?? `${D} day${D === 1 ? "" : "s"} in ${listNames(names)}`.slice(0, 120),
      start_place_id: gateway.id,
      days,
    },
    notices,
  };
}

/** Empty days for manual planning. */
export function blankPlan(inputs: TripInputs, catalog: PlannerCatalog, title?: string): TripPlan {
  const chosen = catalog.places
    .filter((p) => inputs.placeIds.includes(p.id))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return {
    v: 1,
    title: title ?? (chosen.length > 0 ? `My trip to ${listNames(chosen.map((p) => p.name))}` : "My trip").slice(0, 120),
    start_place_id: chosen[0]?.id ?? null,
    days: Array.from({ length: inputs.days }, () => ({ id: newId(), items: [] })),
  };
}

/** A sample itinerary as an editable plan. */
export function templatePlan(template: PlannerTemplate, catalog: PlannerCatalog): TripPlan {
  const { poi, transfer, place } = lookup(catalog);
  const days: PlanDay[] = Array.from({ length: template.days }, () => ({ id: newId(), items: [] }));
  for (const item of template.items) {
    const day = days[item.day - 1];
    if (!day) continue;
    const notes = item.notes ?? undefined;
    if (item.poiId && poi.has(item.poiId)) {
      day.items.push({ id: newId(), type: "poi", poi_id: item.poiId, title: poi.get(item.poiId)!.name, slot: item.slot, notes });
    } else if (item.transferId && transfer.has(item.transferId)) {
      const t = transfer.get(item.transferId)!;
      day.items.push({ id: newId(), type: "transfer", transfer_route_id: t.id, title: transferTitle(t, place), slot: item.slot, notes });
    } else if (item.title) {
      day.items.push({ id: newId(), type: "custom", title: item.title.slice(0, 120), slot: item.slot, notes });
    }
  }
  const first = template.items
    .map((i) => (i.poiId ? poi.get(i.poiId)?.placeId : i.transferId ? transfer.get(i.transferId)?.fromId : undefined))
    .find(Boolean);
  return { v: 1, title: template.title.slice(0, 120), start_place_id: first ?? null, days };
}

/** Places a template visits (for the wizard's inputs). */
export function templatePlaceIds(template: PlannerTemplate, catalog: PlannerCatalog): string[] {
  const { poi, transfer } = lookup(catalog);
  const ids = new Set<string>();
  for (const item of template.items) {
    if (item.poiId && poi.has(item.poiId)) ids.add(poi.get(item.poiId)!.placeId);
    if (item.transferId && transfer.has(item.transferId)) {
      ids.add(transfer.get(item.transferId)!.fromId);
      ids.add(transfer.get(item.transferId)!.toId);
    }
  }
  return [...ids];
}
