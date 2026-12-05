/**
 * A small planning catalog shaped like the Andaman seed, for engine and
 * planner tests. Durations, prices, hours and coordinates here are test
 * values only; they never reach the site.
 */
import type { PlannerCatalog, PlannerPlace, PlannerPoi, PlannerTransfer, TransferMode } from "@/lib/itinerary/catalog";
import { defaultInputs, newId, type DaySlot, type PlanItem, type TripInputs, type TripPlan } from "@/lib/itinerary/schema";

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

const place = (slug: string, name: string, sortOrder: number): PlannerPlace => ({
  id: uuid(),
  slug,
  name,
  label: name,
  url: `/destinations/india/andaman-and-nicobar-islands/${slug}`,
  lat: null,
  lng: null,
  speedKmph: null,
  sortOrder,
});

export const PB = place("port-blair", "Port Blair", 1);
export const HL = place("havelock-island", "Havelock Island", 2);
export const NL = place("neil-island", "Neil Island", 3);
export const BT = place("baratang-island", "Baratang Island", 4);
export const RI = place("ross-island", "Ross Island", 5);

export function makePoi(p: Partial<PlannerPoi> & Pick<PlannerPoi, "name" | "placeId" | "category">): PlannerPoi {
  return {
    id: uuid(),
    url: `/attractions/${p.name.toLowerCase().replace(/\W+/g, "-")}`,
    kind: "attraction",
    area: null,
    lat: null,
    lng: null,
    durationMin: null,
    durationMax: null,
    bestTimes: [],
    bestMonths: [],
    closedWeekdays: [],
    openingHours: null,
    priceMin: null,
    priceMax: null,
    requiresBooking: null,
    permitRequired: null,
    requiresSwimming: null,
    minAge: null,
    kidFriendly: null,
    elderlyFriendly: null,
    mobilityFriendly: null,
    flightBufferHours: null,
    tags: [],
    summary: null,
    ...p,
  };
}

export const POI = {
  cellular: makePoi({ name: "Cellular Jail", placeId: PB.id, category: "historical_site", bestTimes: ["morning", "evening"], tags: ["history"] }),
  show: makePoi({ name: "Light and Sound Show", placeId: PB.id, category: "show", kind: "activity", bestTimes: ["evening"], tags: ["history"] }),
  chidiyatapu: makePoi({ name: "Chidiyatapu", placeId: PB.id, category: "nature", bestTimes: ["sunset"], tags: ["nature", "photography"] }),
  corbyns: makePoi({ name: "Corbyn's Cove", placeId: PB.id, category: "beach", bestTimes: ["morning", "afternoon"], tags: ["beaches"] }),
  radhanagar: makePoi({ name: "Radhanagar Beach", placeId: HL.id, category: "beach", bestTimes: ["afternoon", "sunset"], tags: ["beaches", "photography"] }),
  kalapathar: makePoi({ name: "Kalapathar Beach", placeId: HL.id, category: "beach", bestTimes: ["sunrise", "morning"], tags: ["beaches"] }),
  elephant: makePoi({ name: "Elephant Beach", placeId: HL.id, category: "beach", bestTimes: ["morning"], tags: ["beaches", "scuba-snorkelling"] }),
  scubaHL: makePoi({ name: "Scuba Diving Havelock", placeId: HL.id, category: "dive", kind: "activity", bestTimes: ["morning"], tags: ["scuba-snorkelling"] }),
  snorkelHL: makePoi({ name: "Snorkelling Havelock", placeId: HL.id, category: "snorkel", kind: "activity", bestTimes: ["morning"], tags: ["scuba-snorkelling"] }),
  laxmanpur: makePoi({ name: "Laxmanpur Beach", placeId: NL.id, category: "beach", bestTimes: ["sunset"], tags: ["beaches"] }),
  sitapur: makePoi({ name: "Sitapur Beach", placeId: NL.id, category: "beach", bestTimes: ["sunrise"], tags: ["beaches"] }),
  bharatpur: makePoi({ name: "Bharatpur Beach", placeId: NL.id, category: "beach", bestTimes: ["morning", "afternoon"], tags: ["beaches"] }),
  scubaNL: makePoi({ name: "Scuba Diving Neil", placeId: NL.id, category: "dive", kind: "activity", bestTimes: ["morning"], tags: ["scuba-snorkelling"] }),
  caves: makePoi({ name: "Limestone Caves", placeId: BT.id, category: "cave", bestTimes: ["morning"], tags: ["nature"] }),
  ruins: makePoi({ name: "Ross Island Ruins", placeId: RI.id, category: "historical_site", bestTimes: ["morning", "afternoon"], tags: ["history"] }),
};

const route = (from: PlannerPlace, to: PlannerPlace, mode: TransferMode): PlannerTransfer => ({
  id: uuid(),
  mode,
  fromId: from.id,
  toId: to.id,
  durationMin: null,
  durationMax: null,
  priceMin: null,
  priceMax: null,
  bufferMinutes: 60,
  verified: false,
});

const both = (a: PlannerPlace, b: PlannerPlace, mode: TransferMode) => [route(a, b, mode), route(b, a, mode)];

export const TRANSFERS = [
  ...both(PB, HL, "ferry_govt"),
  ...both(PB, HL, "ferry_private"),
  ...both(HL, NL, "ferry_govt"),
  ...both(HL, NL, "ferry_private"),
  ...both(PB, NL, "ferry_govt"),
  ...both(PB, NL, "ferry_private"),
  ...both(PB, BT, "road"),
  ...both(PB, RI, "boat"),
];

export const transferBetween = (from: PlannerPlace, to: PlannerPlace, mode?: TransferMode) =>
  TRANSFERS.find((t) => t.fromId === from.id && t.toId === to.id && (!mode || t.mode === mode))!;

export function makeCatalog(overrides: Partial<PlannerCatalog> = {}): PlannerCatalog {
  return {
    places: [PB, HL, NL, BT, RI],
    pois: Object.values(POI),
    transfers: TRANSFERS,
    templates: [],
    ...overrides,
  };
}

export function inputs(over: Partial<TripInputs> = {}): TripInputs {
  return { ...defaultInputs([PB.id]), ...over };
}

export const poiAt = (poi: PlannerPoi, slot: DaySlot, extra: Partial<PlanItem> = {}): PlanItem =>
  ({ id: newId(), type: "poi", poi_id: poi.id, title: poi.name, slot, ...extra }) as PlanItem;

export const transferAt = (t: PlannerTransfer, slot: DaySlot): PlanItem => ({ id: newId(), type: "transfer", transfer_route_id: t.id, slot });

export const note = (title: string, slot: DaySlot): PlanItem => ({ id: newId(), type: "custom", title, slot });

/** A plan from day item lists, starting in Port Blair unless told otherwise. */
export function plan(days: PlanItem[][], start: PlannerPlace | null = PB): TripPlan {
  return { v: 1, title: "Test trip", start_place_id: start?.id ?? null, days: days.map((items) => ({ id: newId(), items })) };
}
