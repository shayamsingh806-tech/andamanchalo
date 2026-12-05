/**
 * Phase 4 exit check: the deterministic itinerary engine (opening days and
 * hours, diving before a flight, ferry buffers and more) and the quick
 * planner and repair step that must never produce a plan breaking them.
 */
import { describe, expect, it } from "vitest";
import {
  ASSUMED_FLIGHT_MIN,
  CUSTOM_ALLOWANCE,
  DURATION_ALLOWANCE,
  SLOT_END,
  SLOT_START,
  TRANSFER_ALLOWANCE,
  TRAVEL_ALLOWANCE,
  formatClock,
  scheduleTrip,
  snapshotPlan,
  type WarningCode,
} from "@/lib/itinerary/engine";
import { greedyPlan, templatePlan } from "@/lib/itinerary/greedy";
import { repairPlan } from "@/lib/itinerary/repair";
import { parseOpeningHours } from "@/lib/itinerary/catalog";
import { travelMinutes } from "@/lib/itinerary/geo";
import { tripPlanSchema } from "@/lib/itinerary/schema";
import { BT, HL, NL, PB, POI, RI, inputs, makeCatalog, makePoi, note, plan, poiAt, transferAt, transferBetween } from "./itinerary-fixtures";

const codes = (trip: ReturnType<typeof scheduleTrip>, level?: string) =>
  trip.warnings.filter((w) => !level || w.level === level).map((w) => w.code);
const has = (trip: ReturnType<typeof scheduleTrip>, code: WarningCode) => codes(trip).includes(code);

// 2027-01-04 is a Monday.
const MONDAY = "2027-01-04";

describe("opening days and hours", () => {
  const museum = makePoi({ name: "Museum", placeId: PB.id, category: "museum", closedWeekdays: [1] });
  const catalog = makeCatalog({ pois: [...Object.values(POI), museum] });

  it("flags a stop on its closed day when the dates are known", () => {
    const trip = scheduleTrip(plan([[poiAt(museum, "morning")]]), inputs({ startDate: MONDAY, days: 1 }), catalog);
    const w = trip.warnings.find((x) => x.code === "closed_day")!;
    expect(w.level).toBe("danger");
    expect(w.message).toContain("closed on Mondays");
  });

  it("is fine on an open day, and only a reminder when dates aren't fixed", () => {
    const tuesday = scheduleTrip(plan([[], [poiAt(museum, "morning")]]), inputs({ startDate: MONDAY, days: 2 }), catalog);
    expect(has(tuesday, "closed_day")).toBe(false);
    const undated = scheduleTrip(plan([[poiAt(museum, "morning")]]), inputs({ month: 1, days: 1 }), catalog);
    expect(codes(undated)).toEqual(["closed_day_unknown_date"]);
    expect(undated.warnings[0]!.level).toBe("info");
  });

  it("checks verified opening hours against the planned time", () => {
    const hours = parseOpeningHours({ mon: [["09:00", "17:00"]], tue: [] })!;
    const fort = makePoi({ name: "Fort", placeId: PB.id, category: "historical_site", openingHours: hours, durationMin: 60, durationMax: 60 });
    const cat = makeCatalog({ pois: [fort] });
    // Evening on a Monday starts 17:30: outside 09:00-17:00.
    const late = scheduleTrip(plan([[poiAt(fort, "evening")]]), inputs({ startDate: MONDAY, days: 1 }), cat);
    expect(late.warnings.find((w) => w.code === "outside_hours")?.message).toContain("09:00–17:00");
    // The morning starts at 08:00, before opening.
    expect(has(scheduleTrip(plan([[poiAt(fort, "morning")]]), inputs({ startDate: MONDAY, days: 1 }), cat), "outside_hours")).toBe(true);
    // After a 60-minute note the visit runs 09:00-10:00: inside.
    const ok = scheduleTrip(plan([[note("Breakfast", "morning"), poiAt(fort, "morning")]]), inputs({ startDate: MONDAY, days: 1 }), cat);
    expect(has(ok, "outside_hours")).toBe(false);
    // An empty list for a weekday means closed that day.
    const tuesday = scheduleTrip(plan([[], [poiAt(fort, "afternoon")]]), inputs({ startDate: MONDAY, days: 2 }), cat);
    expect(tuesday.warnings.find((w) => w.code === "closed_day")?.dayIndex).toBe(1);
  });

  it("treats hours still marked todo_verify as unknown", () => {
    expect(parseOpeningHours({ mon: [["09:00", "17:00"]], todo_verify: true })).toBeNull();
    expect(parseOpeningHours({ notes: "varies" })).toBeNull();
    expect(parseOpeningHours(null)).toBeNull();
    expect(parseOpeningHours({ mon: [["25:00", "26:00"], ["10:00", "12:00"]] })).toEqual({ 1: [[600, 720]] });
  });
});

describe("no diving close to the flight home", () => {
  const catalog = makeCatalog();
  const three = (day: number, dive = POI.scubaHL) =>
    plan(
      [0, 1, 2].map((d) => (d === day ? [poiAt(dive, "morning")] : [])),
      HL,
    );

  it("flags a dive on the last day or the day before (the flight may leave early)", () => {
    for (const day of [2, 1]) {
      const trip = scheduleTrip(three(day), inputs({ days: 3, placeIds: [HL.id] }), catalog);
      const w = trip.warnings.find((x) => x.code === "dive_before_flight");
      expect(w?.level, `day ${day + 1}`).toBe("danger");
      expect(w?.dayIndex).toBe(day);
      expect(w?.message).toContain("24 hours");
    }
  });

  it("allows a dive two days before the end", () => {
    const trip = scheduleTrip(three(0), inputs({ days: 3, placeIds: [HL.id] }), catalog);
    expect(has(trip, "dive_before_flight")).toBe(false);
  });

  it("uses the POI's own flight buffer when an editor has set one", () => {
    const shortBuffer = makePoi({ name: "Try Dive", placeId: HL.id, category: "dive", flightBufferHours: 12 });
    const cat = makeCatalog({ pois: [shortBuffer] });
    // Ends 11:00 on day 2 -> 21 h before 08:00 on day 3: fine for a 12 h buffer.
    const trip = scheduleTrip(three(1, shortBuffer), inputs({ days: 3, placeIds: [HL.id] }), cat);
    expect(has(trip, "dive_before_flight")).toBe(false);
    const noRule = makePoi({ name: "Glass Boat", placeId: HL.id, category: "cruise" });
    expect(has(scheduleTrip(three(2, noRule), inputs({ days: 3, placeIds: [HL.id] }), makeCatalog({ pois: [noRule] })), "dive_before_flight")).toBe(false);
    expect(ASSUMED_FLIGHT_MIN).toBe(SLOT_START.morning);
  });
});

describe("ferries and transfers", () => {
  const catalog = makeCatalog();
  const ferry = transferBetween(PB, HL, "ferry_private");

  it("adds the check-in buffer before departure and a planning allowance for an unverified crossing", () => {
    const trip = scheduleTrip(plan([[transferAt(ferry, "morning"), poiAt(POI.radhanagar, "afternoon")], []]), inputs({ days: 2 }), catalog);
    const [t, beach] = trip.days[0]!.items;
    expect(t!.startMin).toBe(SLOT_START.morning + 60);
    expect(t!.bufferMin).toBe(60);
    expect(t!.durationMin).toBe(TRANSFER_ALLOWANCE.ferry_private);
    expect(t!.durationVerified).toBe(false);
    expect(t!.priceMin).toBeNull();
    expect(trip.days[0]!.endPlaceId).toBe(HL.id);
    // The beach follows the ferry, with time to get there from the jetty.
    expect(beach!.travelKind).toBe("allowance");
    expect(beach!.anchor).toBe("sunset");
    expect(trip.days[0]!.transferMin).toBe(TRANSFER_ALLOWANCE.ferry_private + 60);
  });

  it("uses verified durations and fares once an editor has checked the route", () => {
    const verified = { ...ferry, verified: true, durationMin: 90, durationMax: 120, priceMin: 1000, priceMax: 1500 };
    const cat = makeCatalog({ transfers: [verified] });
    const trip = scheduleTrip(plan([[transferAt(verified, "morning")], []]), inputs({ days: 2 }), cat);
    expect(trip.days[0]!.items[0]).toMatchObject({ durationMin: 120, durationVerified: true, priceMin: 1000, priceMax: 1500 });
    expect(trip.cost).toMatchObject({ min: 1000, max: 1500, priced: 1 });
  });

  it("asks for light ferry days", () => {
    const busy = plan([
      [transferAt(ferry, "morning"), poiAt(POI.elephant, "afternoon"), poiAt(POI.kalapathar, "afternoon"), poiAt(POI.radhanagar, "afternoon")],
      [],
    ]);
    expect(has(scheduleTrip(busy, inputs({ days: 2 }), catalog), "ferry_day_busy")).toBe(true);
    const light = plan([[transferAt(ferry, "morning"), poiAt(POI.radhanagar, "afternoon")], []]);
    expect(has(scheduleTrip(light, inputs({ days: 2 }), catalog), "ferry_day_busy")).toBe(false);
  });

  it("warns about a ferry on the day you fly home", () => {
    const trip = scheduleTrip(plan([[transferAt(ferry, "morning")], [transferAt(transferBetween(HL, PB), "morning")]]), inputs({ days: 2 }), catalog);
    expect(trip.warnings.find((w) => w.code === "ferry_last_day")?.dayIndex).toBe(1);
  });

  it("tracks where the traveller is", () => {
    const wrongIsland = scheduleTrip(plan([[poiAt(POI.radhanagar, "morning")]]), inputs({ days: 1 }), catalog);
    expect(wrongIsland.warnings.find((w) => w.code === "wrong_place")?.message).toContain("you are in Port Blair");
    const wrongJetty = scheduleTrip(plan([[transferAt(transferBetween(NL, HL), "morning")]]), inputs({ days: 1 }), catalog);
    expect(has(wrongJetty, "transfer_wrong_origin")).toBe(true);
    const away = scheduleTrip(plan([[transferAt(ferry, "morning")]]), inputs({ days: 1 }), catalog);
    expect(away.warnings.find((w) => w.code === "ends_away")?.message).toContain("ends in Havelock Island");
  });
});

describe("times, travel, sunrise and sunset", () => {
  const catalog = makeCatalog();

  it("anchors sunrise spots before the morning and sunset spots at the end of the afternoon", () => {
    const trip = scheduleTrip(
      plan([[poiAt(POI.kalapathar, "morning"), poiAt(POI.elephant, "morning"), poiAt(POI.radhanagar, "afternoon")]], HL),
      inputs({ days: 1, placeIds: [HL.id], pace: "packed" }),
      catalog,
    );
    const [sunrise, morning, sunset] = trip.days[0]!.items;
    expect(sunrise).toMatchObject({ anchor: "sunrise", startMin: null });
    expect(morning!.startMin).toBe(SLOT_START.morning + TRAVEL_ALLOWANCE);
    expect(sunset!.anchor).toBe("sunset");
    expect(sunset!.endMin).toBe(SLOT_END.afternoon);
    expect(trip.warnings.filter((w) => w.level !== "info")).toEqual([]);
  });

  it("warns when a sunrise or sunset spot is at the wrong time", () => {
    // Sitapur is best only at sunrise, Laxmanpur only at sunset.
    const trip = scheduleTrip(
      plan([[poiAt(POI.bharatpur, "morning"), poiAt(POI.sitapur, "morning"), poiAt(POI.laxmanpur, "morning")]], NL),
      inputs({ days: 1, placeIds: [NL.id] }),
      catalog,
    );
    expect(codes(trip)).toEqual(expect.arrayContaining(["sunrise_slot", "sunset_slot"]));
    // A stop that is good at sunset and at other times isn't forced to sunset.
    const flexible = scheduleTrip(plan([[poiAt(POI.radhanagar, "afternoon"), poiAt(POI.elephant, "afternoon")]], HL), inputs({ days: 1, placeIds: [HL.id] }), catalog);
    expect(codes(flexible).filter((c) => c.endsWith("_slot"))).toEqual([]);
  });

  it("estimates travel from verified coordinates and uses an allowance otherwise", () => {
    const a = makePoi({ name: "A", placeId: HL.id, category: "beach", lat: 11.98, lng: 92.95, durationMin: 60, durationMax: 60 });
    const b = makePoi({ name: "B", placeId: HL.id, category: "beach", lat: 12.02, lng: 92.98, durationMin: 60, durationMax: 60 });
    const c = makePoi({ name: "C", placeId: HL.id, category: "beach" });
    const cat = makeCatalog({ places: [PB, { ...HL, speedKmph: 20 }], pois: [a, b, c] });
    const trip = scheduleTrip(plan([[poiAt(a, "morning"), poiAt(b, "morning"), poiAt(c, "afternoon")]], HL), inputs({ days: 1, placeIds: [HL.id] }), cat);
    const [first, second, third] = trip.days[0]!.items;
    expect(first!.travelMin).toBeNull();
    expect(second).toMatchObject({ travelKind: "estimate", travelMin: travelMinutes({ lat: 11.98, lng: 92.95 }, { lat: 12.02, lng: 92.98 }, 20), durationVerified: true, pin: 2 });
    expect(second!.startMin).toBe(SLOT_START.morning + 60 + second!.travelMin!);
    expect(third).toMatchObject({ travelKind: "allowance", travelMin: TRAVEL_ALLOWANCE, durationMin: DURATION_ALLOWANCE.beach, durationVerified: false, pin: null });
    expect(third!.startMin).toBe(SLOT_START.afternoon + TRAVEL_ALLOWANCE);
    expect(first!.pin).toBe(1);
  });

  it("flags packed days by the traveller's pace", () => {
    const day = [poiAt(POI.cellular, "morning"), poiAt(POI.corbyns, "afternoon"), poiAt(POI.chidiyatapu, "afternoon"), poiAt(POI.show, "evening")];
    expect(has(scheduleTrip(plan([day]), inputs({ days: 1, pace: "relaxed" }), catalog), "packed")).toBe(true);
    expect(has(scheduleTrip(plan([day]), inputs({ days: 1, pace: "packed" }), catalog), "packed")).toBe(false);
  });

  it("writes the computed times into the saved snapshot", () => {
    const p = plan([[note("Arrive", "morning"), poiAt(POI.cellular, "afternoon"), poiAt(POI.show, "evening")]]);
    const snap = snapshotPlan(p, scheduleTrip(p, inputs({ days: 1 }), catalog));
    expect(tripPlanSchema.parse(snap)).toBeTruthy();
    const [arrive, jail, show] = snap.days[0]!.items;
    expect(arrive).toMatchObject({ start_time: "08:00", duration_min: CUSTOM_ALLOWANCE });
    expect(jail).toMatchObject({ title: "Cellular Jail", start_time: formatClock(SLOT_START.afternoon), travel_min_from_prev: null });
    expect(show).toMatchObject({ start_time: "17:50", travel_min_from_prev: TRAVEL_ALLOWANCE });
  });
});

describe("needs, costs and missing content", () => {
  it("warns about swimming, children, older travellers and mobility", () => {
    const swim = makePoi({ name: "Sea Walk", placeId: PB.id, category: "water_sport", requiresSwimming: true, kidFriendly: false, elderlyFriendly: false, mobilityFriendly: false });
    const cat = makeCatalog({ pois: [swim, POI.scubaHL] });
    const trip = scheduleTrip(plan([[poiAt(swim, "morning")]]), inputs({ days: 1, needs: ["non_swimmer", "elderly", "mobility"], children: 1 }), cat);
    expect(codes(trip)).toEqual(expect.arrayContaining(["needs_swimming", "not_for_kids", "not_for_elderly", "not_for_mobility"]));
    const unknown = scheduleTrip(plan([[poiAt(POI.scubaHL, "morning")]], HL), inputs({ days: 3, needs: ["non_swimmer"] }), cat);
    expect(unknown.warnings.find((w) => w.code === "swimming_unknown")?.level).toBe("info");
  });

  it("adds up verified prices per person and counts unpriced stops", () => {
    const paid = makePoi({ name: "Paid", placeId: PB.id, category: "museum", priceMin: 100, priceMax: 300 });
    const free = makePoi({ name: "Free", placeId: PB.id, category: "park", priceMin: 0, priceMax: 0 });
    const cat = makeCatalog({ pois: [paid, free, POI.cellular] });
    const trip = scheduleTrip(plan([[poiAt(paid, "morning"), poiAt(free, "afternoon"), poiAt(POI.cellular, "evening")]]), inputs({ days: 1, adults: 2, budgetInr: 100 }), cat);
    expect(trip.cost).toEqual({ min: 100, max: 300, priced: 2, unpriced: 1 });
    expect(trip.travellers).toBe(2);
    expect(has(trip, "over_budget")).toBe(true);
    expect(has(scheduleTrip(plan([[poiAt(paid, "morning")]]), inputs({ days: 1, budgetInr: 50_000 }), cat), "over_budget")).toBe(false);
  });

  it("keeps stops that are no longer published, flagged", () => {
    const gone = makePoi({ name: "Gone", placeId: PB.id, category: "beach" });
    const trip = scheduleTrip(plan([[poiAt(gone, "morning", { title: "Old Beach" } as never)]]), inputs({ days: 1 }), makeCatalog());
    expect(trip.days[0]!.items[0]!.missing).toBe(true);
    expect(trip.warnings[0]).toMatchObject({ level: "danger", code: "missing" });
    expect(trip.warnings[0]!.message).toContain("Old Beach");
  });
});

describe("quick planner", () => {
  const catalog = makeCatalog();
  const all = [PB.id, HL.id, NL.id];

  it("plans every day, starting and ending at the first place", () => {
    const { plan: p } = greedyPlan(inputs({ placeIds: all, days: 6 }), catalog);
    expect(p.days).toHaveLength(6);
    expect(p.start_place_id).toBe(PB.id);
    expect(p.days[0]!.items[0]).toMatchObject({ type: "custom", title: "Arrive in Port Blair" });
    expect(p.days.at(-1)!.items.at(-1)).toMatchObject({ type: "custom", title: "Departure day" });
    const trip = scheduleTrip(p, inputs({ placeIds: all, days: 6 }), catalog);
    expect(trip.days.at(-1)!.endPlaceId).toBe(PB.id);
    // Back the day before the flight, not on the day itself.
    expect(trip.days.at(-1)!.hasFerry).toBe(false);
    expect(trip.days.at(-2)!.hasFerry).toBe(true);
    expect(tripPlanSchema.safeParse(p).success).toBe(true);
  });

  it("never breaks the engine's serious rules or overfills a day, whatever the inputs", () => {
    const paces = ["relaxed", "balanced", "packed"] as const;
    for (const days of [1, 2, 3, 4, 5, 7, 10]) {
      for (const pace of paces) {
        for (const placeIds of [[PB.id], [HL.id], all, [PB.id, RI.id, BT.id], [PB.id, HL.id, NL.id, RI.id, BT.id]]) {
          const i = inputs({ placeIds, days, pace, interests: ["scuba_snorkelling", "beaches"], startDate: MONDAY });
          const trip = scheduleTrip(greedyPlan(i, catalog).plan, i, catalog);
          const serious = trip.warnings.filter((w) =>
            ["danger"].includes(w.level) || ["wrong_place", "transfer_wrong_origin", "sunrise_slot", "sunset_slot", "packed", "ferry_day_busy"].includes(w.code),
          );
          expect(serious, `${days} days, ${pace}, ${placeIds.length} places`).toEqual([]);
        }
      }
    }
  });

  it("keeps diving away from the end and says so", () => {
    const i = inputs({ placeIds: [HL.id], days: 2, interests: ["scuba_snorkelling"] });
    const result = greedyPlan(i, catalog);
    // Day 1 of 2 is too close to the flight: no dives at all.
    const ids = result.plan.days.flatMap((d) => d.items.map((x) => (x.type === "poi" ? x.poi_id : null)));
    expect(ids).not.toContain(POI.scubaHL.id);
    expect(result.notices.join(" ")).toContain("don't fly within 24 hours of diving");
    const long = greedyPlan(inputs({ placeIds: [HL.id], days: 4, interests: ["scuba_snorkelling"] }), catalog).plan;
    const diveDay = long.days.findIndex((d) => d.items.some((x) => x.type === "poi" && x.poi_id === POI.scubaHL.id));
    expect(diveDay).toBeGreaterThanOrEqual(0);
    expect(diveDay).toBeLessThan(2);
  });

  it("moves morning stops to the afternoon when the morning is full", () => {
    // Havelock's stops are mostly best in the morning; a free day there
    // shouldn't stop at one beach.
    const i = inputs({ placeIds: [HL.id], days: 4, interests: ["beaches", "scuba_snorkelling"] });
    const { plan: p } = greedyPlan(i, catalog);
    const fullDay = p.days[1]!;
    const pois = fullDay.items.filter((x) => x.type === "poi");
    expect(pois.length).toBeGreaterThanOrEqual(2);
    expect(pois.some((x) => x.slot === "afternoon")).toBe(true);
    // Sunrise-only and sunset stops keep their time of day.
    const trip = scheduleTrip(p, i, catalog);
    expect(trip.warnings.filter((w) => w.code === "sunrise_slot" || w.code === "sunset_slot")).toEqual([]);
  });

  it("visits small islands linked only to a hub as day trips", () => {
    const i = inputs({ placeIds: [PB.id, RI.id], days: 3 });
    const { plan: p } = greedyPlan(i, catalog);
    const trip = scheduleTrip(p, i, catalog);
    const tripDay = trip.days.find((d) => d.items.some((x) => x.placeId === RI.id))!;
    expect(tripDay.items.filter((x) => x.mode === "boat")).toHaveLength(2);
    expect(tripDay.startPlaceId).toBe(PB.id);
    expect(tripDay.endPlaceId).toBe(PB.id);
    expect(tripDay.items.some((x) => x.name === "Ross Island Ruins")).toBe(true);
  });

  it("leaves out stops a traveller can't do, and places that don't fit", () => {
    const swim = makePoi({ name: "Sea Walk", placeId: PB.id, category: "water_sport", requiresSwimming: true });
    const cat = makeCatalog({ pois: [...Object.values(POI), swim] });
    const result = greedyPlan(inputs({ placeIds: [PB.id], days: 3, needs: ["non_swimmer"] }), cat);
    expect(result.notices).toContain("We left out Sea Walk because it requires swimming.");
    const short = greedyPlan(inputs({ placeIds: all, days: 2 }), catalog);
    expect(short.plan.days).toHaveLength(2);
    expect(short.notices.some((n) => n.includes("didn't fit in 2 days"))).toBe(true);
  });

  it("turns a sample itinerary into an editable plan", () => {
    const template = {
      id: "00000000-0000-4000-8000-00000000aaaa",
      slug: "t",
      title: "Two days",
      days: 2,
      items: [
        { day: 1, slot: "morning" as const, poiId: null, transferId: null, title: "Arrive", notes: null },
        { day: 1, slot: "afternoon" as const, poiId: POI.cellular.id, transferId: null, title: null, notes: "Bring water." },
        { day: 2, slot: "morning" as const, poiId: null, transferId: transferBetween(PB, RI).id, title: null, notes: null },
        { day: 2, slot: "morning" as const, poiId: "00000000-0000-4000-8000-999999999999", transferId: null, title: null, notes: null },
      ],
    };
    const p = templatePlan(template, catalog);
    expect(p.start_place_id).toBe(PB.id);
    expect(p.days.map((d) => d.items.map((i) => i.type))).toEqual([["custom", "poi"], ["transfer"]]);
    expect(p.days[0]!.items[1]).toMatchObject({ notes: "Bring water.", title: "Cellular Jail" });
  });
});

describe("repairing a generated plan", () => {
  const catalog = makeCatalog();

  it("removes stops on the wrong island, fills missing ferry legs and returns to the start", () => {
    const draft = plan([
      [poiAt(POI.cellular, "morning"), poiAt(POI.radhanagar, "afternoon")], // Havelock without a ferry
      [transferAt(transferBetween(HL, NL), "morning"), poiAt(POI.laxmanpur, "afternoon")], // leaves from Havelock, but we're in Port Blair
      [poiAt(POI.bharatpur, "morning"), poiAt(POI.bharatpur, "afternoon")], // duplicate
    ]);
    const i = inputs({ placeIds: [PB.id, HL.id, NL.id], days: 3 });
    const { plan: fixed, notices } = repairPlan(draft, i, catalog);
    const trip = scheduleTrip(fixed, i, catalog);
    expect(notices.join(" ")).toContain("We removed Radhanagar Beach from Day 1");
    expect(trip.days[1]!.items[0]!.mode).not.toBeNull();
    expect(trip.days[1]!.items.find((x) => x.category)?.name).toBe("Laxmanpur Beach");
    expect(trip.days[2]!.items.filter((x) => x.name === "Bharatpur Beach")).toHaveLength(1);
    expect(trip.days[2]!.endPlaceId).toBe(PB.id);
    expect(notices.join(" ")).toContain("transfer back to Port Blair");
    expect(trip.warnings.filter((w) => ["wrong_place", "transfer_wrong_origin", "ends_away"].includes(w.code))).toEqual([]);
  });

  it("removes dives too close to the flight and pads missing days", () => {
    const draft = plan([[], [poiAt(POI.scubaHL, "morning")]], HL);
    const i = inputs({ placeIds: [HL.id], days: 4 });
    const { plan: fixed, notices } = repairPlan(draft, i, catalog);
    expect(fixed.days).toHaveLength(4);
    // Day 2 of 4 ends 48+ hours before day 4's morning: kept.
    expect(has(scheduleTrip(fixed, i, catalog), "dive_before_flight")).toBe(false);
    const late = repairPlan(plan([[], [], [poiAt(POI.scubaHL, "morning")]], HL), inputs({ placeIds: [HL.id], days: 3 }), catalog);
    expect(late.plan.days[2]!.items).toEqual([]);
    expect(late.notices).toEqual(["We removed Scuba Diving Havelock from Day 3: don't fly within 24 hours of diving."]);
    expect(notices).toEqual([]);
  });

  it("drops unknown stops and routes", () => {
    const fake = makePoi({ name: "Invented", placeId: PB.id, category: "beach" });
    const { plan: fixed } = repairPlan(plan([[poiAt(fake, "morning"), poiAt(POI.cellular, "afternoon")]]), inputs({ days: 1 }), catalog);
    expect(fixed.days[0]!.items.map((x) => x.title)).toEqual(["Cellular Jail"]);
  });
});
