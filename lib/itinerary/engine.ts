/**
 * The deterministic itinerary engine.
 *
 * Whatever made a plan (the AI, the quick planner, a template or the
 * traveller's own drag-and-drop), this engine alone decides times and
 * feasibility. It is a pure function of (plan, inputs, catalog), so the
 * editor re-runs it on every change and the server runs the same code for
 * PDFs and quotes.
 *
 * It computes, per item: an approximate start time, duration, travel time
 * from the previous stop and price; per day: load, cost and where you are;
 * and warnings for the rules in the spec:
 *   - opening days and hours (only when verified),
 *   - no diving within flight_buffer_hours (default 24) of the flight home,
 *   - buffer time and light days around ferries,
 *   - sunrise and sunset spots at the right time of day,
 *   - packed days, the wrong island, special needs, season.
 *
 * Unverified facts are never invented. A missing duration becomes a planning
 * allowance and a missing coordinate a travel allowance, both flagged so the
 * UI can say "allowance, not verified". Missing prices stay out of the cost.
 */
import { lookup, transferTitle, type PlannerCatalog, type PlannerPoi, type PlannerTransfer, type PoiCategory, type TransferMode } from "./catalog";
import { hasCoords, travelMinutes } from "./geo";
import { DAY_SLOTS, dayDate, travelMonth, type DaySlot, type Pace, type PlanItem, type TripInputs, type TripPlan } from "./schema";

/* ---- planning conventions (not facts about any place) -------------------- */

/** When each part of the day starts and ends, in minutes after midnight. */
export const SLOT_START: Record<DaySlot, number> = { morning: 8 * 60, afternoon: 13 * 60 + 30, evening: 17 * 60 + 30 };
export const SLOT_END: Record<DaySlot, number> = { morning: 12 * 60 + 30, afternoon: 17 * 60 + 30, evening: 21 * 60 + 30 };

/** Time set aside for a POI whose duration hasn't been verified. */
export const DURATION_ALLOWANCE: Record<PoiCategory, number> = {
  beach: 150,
  museum: 90,
  historical_site: 120,
  viewpoint: 60,
  island: 240,
  nature: 120,
  wildlife: 120,
  cave: 150,
  waterfall: 120,
  park: 90,
  market: 60,
  water_sport: 120,
  dive: 180,
  snorkel: 150,
  trek: 180,
  cruise: 150,
  show: 60,
  other: 90,
};

/** Time set aside for a transfer whose duration hasn't been verified. */
export const TRANSFER_ALLOWANCE: Record<TransferMode, number> = {
  ferry_govt: 180,
  ferry_private: 180,
  flight: 120,
  road: 180,
  boat: 60,
};

export const CUSTOM_ALLOWANCE = 60;
/** Between two stops when either has no verified coordinates. */
export const TRAVEL_ALLOWANCE = 20;

/** Minutes of activities + travel that make a full day at each pace. */
export const DAY_CAPACITY: Record<Pace, number> = { relaxed: 360, balanced: 480, packed: 600 };
/** Planned stops (not counting notes) per day at each pace. */
export const DAY_STOPS: Record<Pace, number> = { relaxed: 3, balanced: 4, packed: 6 };

/** Diving and similar: no flying within this many hours (spec: 18–24 h). */
export const DEFAULT_DIVE_FLIGHT_BUFFER_HOURS = 24;
/**
 * The flight home's time isn't known, so the dive rule assumes the earliest
 * plausible one: the start of the last day's morning.
 */
export const ASSUMED_FLIGHT_MIN = SLOT_START.morning;

export const FERRY_MODES: ReadonlySet<TransferMode> = new Set(["ferry_govt", "ferry_private"]);
const WATER_CATEGORIES: ReadonlySet<PoiCategory> = new Set(["dive", "snorkel", "water_sport"]);
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/* ---- output types --------------------------------------------------------- */

export type WarningLevel = "info" | "warn" | "danger";
export type WarningCode =
  | "missing"
  | "closed_day"
  | "closed_day_unknown_date"
  | "outside_hours"
  | "dive_before_flight"
  | "ferry_day_busy"
  | "ferry_last_day"
  | "transfer_wrong_origin"
  | "wrong_place"
  | "ends_away"
  | "sunrise_slot"
  | "sunset_slot"
  | "packed"
  | "slot_overflow"
  | "needs_swimming"
  | "swimming_unknown"
  | "not_for_kids"
  | "min_age"
  | "not_for_elderly"
  | "not_for_mobility"
  | "season"
  | "permit"
  | "booking"
  | "duplicate"
  | "over_budget";

export interface Warning {
  level: WarningLevel;
  code: WarningCode;
  /** 0-based day, or null for the whole trip. */
  dayIndex: number | null;
  itemId?: string;
  message: string;
}

export interface CostRange {
  /** Per person, rupees, over the items with a verified price. */
  min: number;
  max: number;
  priced: number;
  unpriced: number;
}

export interface ScheduledItem {
  item: PlanItem;
  dayIndex: number;
  name: string;
  url: string | null;
  /** The place the item happens in (for a transfer: where it arrives). */
  placeId: string | null;
  category: PoiCategory | null;
  mode: TransferMode | null;
  /** Approximate start, minutes after midnight; null for sunrise items. */
  startMin: number | null;
  endMin: number | null;
  anchor: "sunrise" | "sunset" | null;
  durationMin: number;
  /** false: a planning allowance, not a verified duration. */
  durationVerified: boolean;
  travelMin: number | null;
  travelKind: "estimate" | "allowance" | null;
  /** Transfers: be there this long before departure. */
  bufferMin: number;
  priceMin: number | null;
  priceMax: number | null;
  lat: number | null;
  lng: number | null;
  /** Map pin number within the day (POIs with coordinates only). */
  pin: number | null;
  /** The POI or route is no longer in our published content. */
  missing: boolean;
}

export interface ScheduledDay {
  index: number;
  id: string;
  /** ISO date when the trip has a start date. */
  date: string | null;
  weekday: number | null;
  startPlaceId: string | null;
  endPlaceId: string | null;
  items: ScheduledItem[];
  activityMin: number;
  travelMin: number;
  transferMin: number;
  loadMin: number;
  capacityMin: number;
  stops: number;
  hasFerry: boolean;
  cost: CostRange;
  warnings: Warning[];
}

export interface ScheduledTrip {
  days: ScheduledDay[];
  /** Day warnings plus trip-wide ones, most serious first. */
  warnings: Warning[];
  cost: CostRange;
  travellers: number;
  travelMin: number;
  transferMin: number;
}

/* ---- helpers ------------------------------------------------------------- */

export const slotOrder = (slot: DaySlot) => DAY_SLOTS.indexOf(slot);

/** Items in the order they happen: by slot, then as listed. */
export function orderedItems<T extends { slot: DaySlot }>(items: readonly T[]): T[] {
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => slotOrder(a.item.slot) - slotOrder(b.item.slot) || a.i - b.i)
    .map((x) => x.item);
}

export function formatClock(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

const emptyCost = (): CostRange => ({ min: 0, max: 0, priced: 0, unpriced: 0 });

function addCost(cost: CostRange, min: number | null, max: number | null): void {
  if (min == null && max == null) {
    cost.unpriced += 1;
    return;
  }
  cost.min += min ?? max!;
  cost.max += max ?? min!;
  cost.priced += 1;
}

export function diveBufferHours(poi: PlannerPoi): number {
  if (poi.flightBufferHours != null) return poi.flightBufferHours;
  return poi.category === "dive" ? DEFAULT_DIVE_FLIGHT_BUFFER_HOURS : 0;
}

/** Duration in minutes and whether it's verified. */
export function poiDuration(poi: PlannerPoi): { minutes: number; verified: boolean } {
  if (poi.durationMin != null || poi.durationMax != null) {
    const min = poi.durationMin ?? poi.durationMax!;
    const max = poi.durationMax ?? poi.durationMin!;
    return { minutes: Math.round((min + max) / 2), verified: true };
  }
  return { minutes: DURATION_ALLOWANCE[poi.category], verified: false };
}

export function transferDuration(t: PlannerTransfer): { minutes: number; verified: boolean } {
  if (t.verified && (t.durationMin != null || t.durationMax != null)) {
    return { minutes: t.durationMax ?? t.durationMin!, verified: true };
  }
  return { minutes: TRANSFER_ALLOWANCE[t.mode], verified: false };
}

const onlyAt = (poi: PlannerPoi, time: "sunrise" | "sunset") =>
  poi.bestTimes.includes(time) && poi.bestTimes.every((t) => t === time || (time === "sunset" && t === "evening"));

function monthRange(months: number[]): string {
  const sorted = [...months].sort((a, b) => a - b);
  return sorted.map((m) => MONTHS[m - 1]).join(", ");
}

/* ---- the engine ----------------------------------------------------------- */

export function scheduleTrip(plan: TripPlan, inputs: TripInputs, catalog: PlannerCatalog): ScheduledTrip {
  const { place, poi: poiById, transfer: transferById } = lookup(catalog);
  const capacity = DAY_CAPACITY[inputs.pace];
  const maxStops = DAY_STOPS[inputs.pace];
  const month = travelMonth(inputs);
  const lastDay = plan.days.length - 1;
  const needs = new Set(inputs.needs);
  const hasKids = needs.has("kids") || inputs.children > 0;
  const placeName = (id: string | null) => (id ? (place.get(id)?.name ?? "another place") : "another place");

  const seen = new Map<string, number>();
  let loc: string | null = plan.start_place_id;
  // Where the trip starts, if not set: the first place anything happens.
  if (!loc) {
    outer: for (const day of plan.days) {
      for (const item of orderedItems(day.items)) {
        if (item.type === "poi" && poiById.get(item.poi_id)) {
          loc = poiById.get(item.poi_id)!.placeId;
          break outer;
        }
        if (item.type === "transfer" && transferById.get(item.transfer_route_id)) {
          loc = transferById.get(item.transfer_route_id)!.fromId;
          break outer;
        }
      }
    }
  }
  const tripStart = loc;

  const days: ScheduledDay[] = plan.days.map((day, dayIndex) => {
    const date = dayDate(inputs, dayIndex);
    const weekday = date ? date.getUTCDay() : null;
    const warnings: Warning[] = [];
    const warn = (level: WarningLevel, code: WarningCode, message: string, itemId?: string) =>
      warnings.push({ level, code, dayIndex, itemId, message });
    const dayLabel = `Day ${dayIndex + 1}`;
    const startPlaceId = loc;
    const cost = emptyCost();
    const items: ScheduledItem[] = [];
    let cursor = SLOT_START.morning;
    let currentSlot: DaySlot = "morning";
    let prev: ScheduledItem | null = null;
    let activityMin = 0;
    let travelTotal = 0;
    let transferMin = 0;
    let stops = 0;
    let pin = 0;
    let hasFerry = false;

    const ordered = orderedItems(day.items);
    ordered.forEach((item, position) => {
      if (slotOrder(item.slot) > slotOrder(currentSlot)) {
        currentSlot = item.slot;
        cursor = Math.max(cursor, SLOT_START[item.slot]);
      }
      const base: ScheduledItem = {
        item,
        dayIndex,
        name: item.title ?? "Untitled",
        url: null,
        placeId: loc,
        category: null,
        mode: null,
        startMin: null,
        endMin: null,
        anchor: null,
        durationMin: 0,
        durationVerified: false,
        travelMin: null,
        travelKind: null,
        bufferMin: 0,
        priceMin: null,
        priceMax: null,
        lat: null,
        lng: null,
        pin: null,
        missing: false,
      };

      /* custom notes ("Arrive and check in") */
      if (item.type === "custom") {
        const s = { ...base, startMin: cursor, durationMin: CUSTOM_ALLOWANCE, endMin: cursor + CUSTOM_ALLOWANCE };
        cursor = s.endMin;
        items.push(s);
        prev = s;
        return;
      }

      /* transfers */
      if (item.type === "transfer") {
        const route = transferById.get(item.transfer_route_id);
        if (!route) {
          warn("danger", "missing", `${dayLabel}: "${item.title ?? "A transfer"}" is no longer in our guide. Remove it or pick another route.`, item.id);
          items.push({ ...base, missing: true });
          return;
        }
        if (loc && route.fromId !== loc) {
          warn(
            "warn",
            "transfer_wrong_origin",
            `${dayLabel}: this ${transferTitle(route, place)} leaves from ${placeName(route.fromId)}, but at this point you are in ${placeName(loc)}.`,
            item.id,
          );
        }
        const { minutes, verified } = transferDuration(route);
        const start = cursor + route.bufferMinutes;
        const s: ScheduledItem = {
          ...base,
          name: transferTitle(route, place),
          placeId: route.toId,
          mode: route.mode,
          startMin: start,
          endMin: start + minutes,
          durationMin: minutes,
          durationVerified: verified,
          bufferMin: route.bufferMinutes,
          priceMin: route.verified ? route.priceMin : null,
          priceMax: route.verified ? route.priceMax : null,
        };
        addCost(cost, s.priceMin, s.priceMax);
        transferMin += minutes + route.bufferMinutes;
        cursor = s.endMin!;
        loc = route.toId;
        if (FERRY_MODES.has(route.mode)) hasFerry = true;
        items.push(s);
        prev = s;
        return;
      }

      /* points of interest */
      const poi = poiById.get(item.poi_id);
      if (!poi) {
        warn("danger", "missing", `${dayLabel}: "${item.title ?? "A stop"}" is no longer in our guide. Remove it or pick another.`, item.id);
        items.push({ ...base, missing: true });
        return;
      }
      stops += 1;
      seen.set(poi.id, (seen.get(poi.id) ?? 0) + 1);
      const { minutes, verified } = poiDuration(poi);

      // Travel from the previous stop on the same island.
      let travel: number | null = null;
      let travelKind: ScheduledItem["travelKind"] = null;
      if (prev && !prev.missing && prev.mode === null && prev.category !== null) {
        const prevPoi = poiById.get((prev.item as { poi_id: string }).poi_id);
        if (prevPoi && prevPoi.placeId === poi.placeId && hasCoords(prevPoi) && hasCoords(poi)) {
          travel = travelMinutes(prevPoi, poi, place.get(poi.placeId)?.speedKmph);
          travelKind = "estimate";
        } else {
          travel = TRAVEL_ALLOWANCE;
          travelKind = "allowance";
        }
      } else if (prev && prev.mode !== null) {
        // From the jetty or bus stand to the first stop.
        travel = TRAVEL_ALLOWANCE;
        travelKind = "allowance";
      }
      travelTotal += travel ?? 0;

      // Sunrise and sunset anchors.
      let anchor: ScheduledItem["anchor"] = null;
      let start = cursor + (travel ?? 0);
      const firstOfDay = position === 0 || ordered.slice(0, position).every((i) => i.type === "custom");
      if (poi.bestTimes.includes("sunrise") && item.slot === "morning" && firstOfDay) {
        anchor = "sunrise";
      } else if (onlyAt(poi, "sunrise")) {
        warn("warn", "sunrise_slot", `${dayLabel}: ${poi.name} is best at sunrise. Make it the first stop of a morning.`, item.id);
      } else if (poi.bestTimes.includes("sunset")) {
        const laterInSlot = ordered.slice(position + 1).some((i) => i.slot === item.slot && i.type !== "custom");
        const earlierInEvening = ordered.slice(0, position).some((i) => i.slot === "evening" && i.type !== "custom");
        const okAfternoon = item.slot === "afternoon" && !laterInSlot;
        const okEvening = item.slot === "evening" && !earlierInEvening;
        if (okAfternoon || okEvening) {
          anchor = "sunset";
          // Arrive in time to stay until sunset (the end of the afternoon).
          if (okAfternoon) start = Math.max(start, SLOT_END.afternoon - minutes);
        } else if (onlyAt(poi, "sunset")) {
          warn("warn", "sunset_slot", `${dayLabel}: ${poi.name} is best at sunset. Make it the last stop of the afternoon or the first of the evening.`, item.id);
        }
      }

      const s: ScheduledItem = {
        ...base,
        name: poi.name,
        url: poi.url,
        placeId: poi.placeId,
        category: poi.category,
        startMin: anchor === "sunrise" ? null : start,
        endMin: anchor === "sunrise" ? null : start + minutes,
        anchor,
        durationMin: minutes,
        durationVerified: verified,
        travelMin: travel,
        travelKind,
        priceMin: poi.priceMin,
        priceMax: poi.priceMax,
        lat: poi.lat,
        lng: poi.lng,
        pin: hasCoords(poi) ? ++pin : null,
      };
      // A sunrise visit happens before the morning starts; everything else moves the clock on.
      if (anchor !== "sunrise") cursor = s.endMin!;
      activityMin += minutes;
      addCost(cost, poi.priceMin, poi.priceMax);
      items.push(s);
      prev = s;

      /* rules for this stop */
      if (loc && poi.placeId !== loc) {
        warn(
          "warn",
          "wrong_place",
          `${dayLabel}: ${poi.name} is in ${placeName(poi.placeId)}, but at this point you are in ${placeName(loc)}. Add a transfer first or move it to another day.`,
          item.id,
        );
      }
      if (poi.closedWeekdays.length > 0) {
        if (weekday != null && poi.closedWeekdays.includes(weekday)) {
          warn("danger", "closed_day", `${dayLabel}: ${poi.name} is closed on ${WEEKDAYS[weekday]}s.`, item.id);
        } else if (weekday == null) {
          const names = poi.closedWeekdays.map((d) => `${WEEKDAYS[d]}s`).join(" and ");
          warn("info", "closed_day_unknown_date", `${poi.name} is closed on ${names}. Check this when you fix your dates.`, item.id);
        }
      }
      if (weekday != null && poi.openingHours && s.startMin != null && s.endMin != null) {
        const ranges = poi.openingHours[weekday];
        if (ranges && ranges.length > 0 && !ranges.some(([open, close]) => s.startMin! >= open && s.endMin! <= close)) {
          const hours = ranges.map(([o, c]) => `${formatClock(o)}–${formatClock(c)}`).join(", ");
          warn("warn", "outside_hours", `${dayLabel}: ${poi.name} is open ${hours} on ${WEEKDAYS[weekday]}s; this plan has you there around ${formatClock(s.startMin)}.`, item.id);
        } else if (ranges && ranges.length === 0 && !poi.closedWeekdays.includes(weekday)) {
          warn("danger", "closed_day", `${dayLabel}: ${poi.name} is closed on ${WEEKDAYS[weekday]}s.`, item.id);
        }
      }
      const buffer = diveBufferHours(poi);
      if (buffer > 0) {
        const endMin = s.endMin ?? SLOT_START.morning;
        const hoursToFlight = (lastDay - dayIndex) * 24 + (ASSUMED_FLIGHT_MIN - endMin) / 60;
        if (hoursToFlight < buffer) {
          warn(
            "danger",
            "dive_before_flight",
            `${dayLabel}: ${poi.name} is too close to your flight home. Don't fly within ${buffer} hours of diving, and your flight may leave early on your last day, so move it to an earlier day.`,
            item.id,
          );
        }
      }
      if (needs.has("non_swimmer")) {
        if (poi.requiresSwimming === true) {
          warn("danger", "needs_swimming", `${dayLabel}: ${poi.name} requires swimming, and someone in your group can't swim.`, item.id);
        } else if (poi.requiresSwimming == null && WATER_CATEGORIES.has(poi.category)) {
          warn("info", "swimming_unknown", `${poi.name}: ask the operator whether non-swimmers can join.`, item.id);
        }
      }
      if (hasKids) {
        if (poi.kidFriendly === false) warn("warn", "not_for_kids", `${dayLabel}: ${poi.name} isn't suitable for young children.`, item.id);
        else if (poi.minAge != null && poi.minAge > 0) warn("info", "min_age", `${poi.name} has a minimum age of ${poi.minAge}.`, item.id);
      }
      if (needs.has("elderly") && poi.elderlyFriendly === false) {
        warn("warn", "not_for_elderly", `${dayLabel}: ${poi.name} may be hard going for older travellers.`, item.id);
      }
      if (needs.has("mobility") && poi.mobilityFriendly === false) {
        warn("warn", "not_for_mobility", `${dayLabel}: ${poi.name} isn't accessible for limited mobility.`, item.id);
      }
      if (month != null && poi.bestMonths.length > 0 && !poi.bestMonths.includes(month)) {
        warn("info", "season", `${poi.name} is best visited in ${monthRange(poi.bestMonths)}.`, item.id);
      }
      if (poi.permitRequired === true) warn("info", "permit", `${poi.name} needs a permit. See its page for details.`, item.id);
      if (poi.requiresBooking === true) warn("info", "booking", `${poi.name} needs booking ahead.`, item.id);
    });

    /* rules for the whole day */
    const loadMin = activityMin + travelTotal + transferMin;
    if (loadMin > capacity || stops > maxStops) {
      warn("warn", "packed", `${dayLabel} is very packed (about ${Math.round(loadMin / 60)} h of activities and travel). Consider moving something to another day.`);
    } else {
      const evening = items.filter((i) => i.item.slot === "evening" && i.endMin != null);
      if (evening.some((i) => i.endMin! > SLOT_END.evening + 30)) {
        warn("info", "slot_overflow", `${dayLabel} runs late into the evening.`);
      }
    }
    if (hasFerry) {
      const other = activityMin + travelTotal;
      if (other > capacity * 0.5 || stops > Math.max(1, maxStops - 2)) {
        warn("warn", "ferry_day_busy", `${dayLabel} has a ferry. Ferries can run late or be cancelled in bad weather, so keep ferry days light.`);
      }
      if (dayIndex === lastDay && plan.days.length > 1) {
        warn("warn", "ferry_last_day", `${dayLabel}: you take a ferry on the day you leave. Ferries can be delayed, so try to be back the day before your flight.`);
      }
    }

    return {
      index: dayIndex,
      id: day.id,
      date: date ? date.toISOString().slice(0, 10) : null,
      weekday,
      startPlaceId,
      endPlaceId: loc,
      items,
      activityMin,
      travelMin: travelTotal,
      transferMin,
      loadMin,
      capacityMin: capacity,
      stops,
      hasFerry,
      cost,
      warnings,
    };
  });

  /* trip-wide rules */
  const tripWarnings: Warning[] = [];
  const endPlace = days.at(-1)?.endPlaceId ?? null;
  if (tripStart && endPlace && endPlace !== tripStart) {
    tripWarnings.push({
      level: "warn",
      code: "ends_away",
      dayIndex: lastDay,
      message: `Your trip starts in ${placeName(tripStart)} but ends in ${placeName(endPlace)}. Add a transfer back before you leave.`,
    });
  }
  for (const [poiId, count] of seen) {
    if (count > 1) {
      tripWarnings.push({ level: "info", code: "duplicate", dayIndex: null, message: `${poiById.get(poiId)!.name} is in the plan ${count} times.` });
    }
  }
  const cost = days.reduce((acc, d) => {
    acc.min += d.cost.min;
    acc.max += d.cost.max;
    acc.priced += d.cost.priced;
    acc.unpriced += d.cost.unpriced;
    return acc;
  }, emptyCost());
  const travellers = inputs.adults + inputs.children;
  if (inputs.budgetInr != null && cost.priced > 0 && cost.min * travellers > inputs.budgetInr) {
    tripWarnings.push({
      level: "warn",
      code: "over_budget",
      dayIndex: null,
      message: "Activities and transfers with known prices already cost more than your budget, before stays and food.",
    });
  }

  const rank: Record<WarningLevel, number> = { danger: 0, warn: 1, info: 2 };
  const warnings = [...days.flatMap((d) => d.warnings), ...tripWarnings].sort(
    (a, b) => rank[a.level] - rank[b.level] || (a.dayIndex ?? 99) - (b.dayIndex ?? 99),
  );
  return {
    days,
    warnings,
    cost,
    travellers,
    travelMin: days.reduce((n, d) => n + d.travelMin, 0),
    transferMin: days.reduce((n, d) => n + d.transferMin, 0),
  };
}

/**
 * The plan with the engine's times, durations and names written into each
 * item: what gets saved, shared, quoted and printed.
 */
export function snapshotPlan(plan: TripPlan, scheduled: ScheduledTrip): TripPlan {
  return {
    ...plan,
    days: plan.days.map((day, i) => {
      const byId = new Map(scheduled.days[i]?.items.map((s) => [s.item.id, s]) ?? []);
      return {
        ...day,
        items: orderedItems(day.items).map((item) => {
          const s = byId.get(item.id);
          if (!s) return item;
          return {
            ...item,
            ...(item.type !== "custom" && !s.missing ? { title: s.name } : {}),
            start_time: s.startMin != null ? formatClock(s.startMin) : null,
            duration_min: s.missing ? null : s.durationMin,
            travel_min_from_prev: s.travelMin,
          } as PlanItem;
        }),
      };
    }),
  };
}
