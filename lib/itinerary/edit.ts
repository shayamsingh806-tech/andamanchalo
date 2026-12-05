/**
 * Plan edits used by the editor: pure functions that return a new plan, so
 * they are easy to test and to undo. Items are kept in day order by slot
 * (orderedItems), which is also the order the editor shows them in.
 */
import type { PlannerPoi } from "./catalog";
import { orderedItems, slotOrder, type ScheduledTrip } from "./engine";
import {
  MAX_ITEMS_PER_DAY,
  MAX_TRIP_DAYS,
  emptyDay,
  newId,
  type DaySlot,
  type PlanDay,
  type PlanItem,
  type TripPlan,
} from "./schema";

export const poiPlanItem = (poi: PlannerPoi, slot: DaySlot): PlanItem => ({
  id: newId(),
  type: "poi",
  poi_id: poi.id,
  title: poi.name,
  slot,
});

export const customPlanItem = (title: string, slot: DaySlot, notes?: string): PlanItem => ({
  id: newId(),
  type: "custom",
  title: title.trim().slice(0, 120) || "Note",
  slot,
  ...(notes ? { notes: notes.slice(0, 500) } : {}),
});

/** Strip the engine's saved snapshot: the editor recomputes it. */
function clean(item: PlanItem): PlanItem {
  const rest = { ...item };
  delete rest.start_time;
  delete rest.duration_min;
  delete rest.travel_min_from_prev;
  return rest;
}

const mapDays = (plan: TripPlan, fn: (day: PlanDay, index: number) => PlanDay): TripPlan => ({
  ...plan,
  days: plan.days.map(fn),
});

export function findItem(plan: TripPlan, itemId: string): { dayIndex: number; item: PlanItem } | null {
  for (let dayIndex = 0; dayIndex < plan.days.length; dayIndex++) {
    const item = plan.days[dayIndex]!.items.find((i) => i.id === itemId);
    if (item) return { dayIndex, item };
  }
  return null;
}

export const isDayFull = (day: PlanDay) => day.items.length >= MAX_ITEMS_PER_DAY;

/** Where an item lands in a day's ordered list to be `index`-th in `slot`. */
function insertAt(items: PlanItem[], slot: DaySlot, index: number, item: PlanItem): PlanItem[] {
  const ordered = orderedItems(items);
  const inSlot = ordered.filter((i) => i.slot === slot);
  const before = inSlot[index];
  const position = before
    ? ordered.indexOf(before)
    : ordered.filter((i) => slotOrder(i.slot) <= slotOrder(slot)).length;
  return [...ordered.slice(0, position), { ...item, slot }, ...ordered.slice(position)];
}

/** Add an item to a day (at the end of its slot unless `index` is given). Null when the day is full. */
export function addItem(plan: TripPlan, dayIndex: number, item: PlanItem, index = Number.POSITIVE_INFINITY): TripPlan | null {
  const day = plan.days[dayIndex];
  if (!day || isDayFull(day)) return null;
  return mapDays(plan, (d, i) => (i === dayIndex ? { ...d, items: insertAt(d.items, item.slot, index, item) } : d));
}

export function removeItem(plan: TripPlan, itemId: string): TripPlan {
  return mapDays(plan, (d) => (d.items.some((i) => i.id === itemId) ? { ...d, items: d.items.filter((i) => i.id !== itemId) } : d));
}

export function updateItem(plan: TripPlan, itemId: string, patch: { notes?: string; title?: string }): TripPlan {
  return mapDays(plan, (d) => ({
    ...d,
    items: d.items.map((i) => {
      if (i.id !== itemId) return i;
      const next = { ...i } as PlanItem;
      if (patch.notes !== undefined) {
        const notes = patch.notes.trim().slice(0, 500);
        if (notes) next.notes = notes;
        else delete next.notes;
      }
      if (patch.title !== undefined && next.type === "custom") next.title = patch.title.trim().slice(0, 120) || next.title;
      return next;
    }),
  }));
}

/**
 * Move an item to `index` within (`dayIndex`, `slot`). Returns null when the
 * target day is full (moving within the same day is always allowed).
 */
export function moveItem(plan: TripPlan, itemId: string, dayIndex: number, slot: DaySlot, index: number): TripPlan | null {
  const found = findItem(plan, itemId);
  const target = plan.days[dayIndex];
  if (!found || !target) return null;
  if (found.dayIndex !== dayIndex && isDayFull(target)) return null;
  const item = clean(found.item);
  return mapDays(plan, (d, i) => {
    const without = d.items.filter((x) => x.id !== itemId);
    return i === dayIndex ? { ...d, items: insertAt(without, slot, index, item) } : { ...d, items: without };
  });
}

/** One step earlier or later in the day, crossing into the next slot at the edges. */
export function nudgeItem(plan: TripPlan, itemId: string, direction: -1 | 1): TripPlan {
  const found = findItem(plan, itemId);
  if (!found) return plan;
  const day = plan.days[found.dayIndex]!;
  const ordered = orderedItems(day.items);
  const inSlot = ordered.filter((i) => i.slot === found.item.slot);
  const at = inSlot.findIndex((i) => i.id === itemId);
  const slots = ["morning", "afternoon", "evening"] as const;
  const slotIndex = slots.indexOf(found.item.slot);
  if (direction === -1) {
    if (at > 0) return moveItem(plan, itemId, found.dayIndex, found.item.slot, at - 1) ?? plan;
    if (slotIndex > 0) return moveItem(plan, itemId, found.dayIndex, slots[slotIndex - 1]!, Number.POSITIVE_INFINITY) ?? plan;
    return plan;
  }
  if (at < inSlot.length - 1) return moveItem(plan, itemId, found.dayIndex, found.item.slot, at + 1) ?? plan;
  if (slotIndex < slots.length - 1) return moveItem(plan, itemId, found.dayIndex, slots[slotIndex + 1]!, 0) ?? plan;
  return plan;
}

/** Replace a stop with a similar one, keeping its slot and the traveller's note. */
export function swapPoi(plan: TripPlan, itemId: string, poi: PlannerPoi): TripPlan {
  return mapDays(plan, (d) => ({
    ...d,
    items: d.items.map((i) =>
      i.id === itemId && i.type === "poi"
        ? { id: i.id, type: "poi", poi_id: poi.id, title: poi.name, slot: i.slot, ...(i.notes ? { notes: i.notes } : {}) }
        : i,
    ),
  }));
}

/** Insert an empty day after `afterIndex` (default: before the last day, which is usually departure). */
export function addDay(plan: TripPlan, afterIndex?: number): TripPlan | null {
  if (plan.days.length >= MAX_TRIP_DAYS) return null;
  const at = afterIndex == null ? Math.max(0, plan.days.length - 1) : Math.min(afterIndex + 1, plan.days.length);
  return { ...plan, days: [...plan.days.slice(0, at), emptyDay(), ...plan.days.slice(at)] };
}

export function removeDay(plan: TripPlan, dayIndex: number): TripPlan | null {
  if (plan.days.length <= 1 || !plan.days[dayIndex]) return null;
  return { ...plan, days: plan.days.filter((_, i) => i !== dayIndex) };
}

export function setDayNote(plan: TripPlan, dayIndex: number, note: string): TripPlan {
  return mapDays(plan, (d, i) => {
    if (i !== dayIndex) return d;
    const text = note.trim().slice(0, 500);
    const rest = { ...d };
    delete rest.note;
    return text ? { ...rest, note: text } : rest;
  });
}

export const renamePlan = (plan: TripPlan, title: string): TripPlan => ({
  ...plan,
  title: title.trim().slice(0, 120) || plan.title,
});

export const planHasPoi = (plan: TripPlan, poiId: string) =>
  plan.days.some((d) => d.items.some((i) => i.type === "poi" && i.poi_id === poiId));

/**
 * The best place for a new stop: the least busy day spent on the stop's
 * island (not the departure day when there's another choice), in a slot the
 * stop suits. Falls back to the least busy day.
 */
export function bestSpotFor(plan: TripPlan, scheduled: ScheduledTrip, poi: PlannerPoi): { dayIndex: number; slot: DaySlot } {
  const last = plan.days.length - 1;
  const candidates = scheduled.days
    .filter((d) => !plan.days[d.index] || !isDayFull(plan.days[d.index]!))
    .map((d) => ({
      index: d.index,
      onIsland: d.endPlaceId === poi.placeId || d.items.some((s) => s.placeId === poi.placeId && s.mode === null),
      load: d.loadMin / Math.max(1, d.capacityMin),
    }));
  const pick = (list: typeof candidates) =>
    [...list].sort((a, b) => Number(a.index === last && last > 0) - Number(b.index === last && last > 0) || a.load - b.load)[0];
  const best = pick(candidates.filter((c) => c.onIsland)) ?? pick(candidates) ?? { index: 0 };
  const t = new Set(poi.bestTimes);
  const slot: DaySlot =
    t.size === 0 || t.has("morning") || t.has("sunrise")
      ? "morning"
      : t.has("afternoon") || t.has("sunset")
        ? "afternoon"
        : "evening";
  return { dayIndex: best.index, slot };
}
