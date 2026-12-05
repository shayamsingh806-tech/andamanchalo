/**
 * Builder pieces around the engine: plan edits (editor), calendar export,
 * share text, the NDJSON stream and the grounded AI mapping.
 */
import { describe, expect, it } from "vitest";
import {
  aiPlanSchema,
  buildCandidates,
  buildPrompt,
  mockAiPlan,
  toPlanDay,
  toTripPlan,
} from "@/lib/itinerary/ai-plan";
import {
  addDay,
  addItem,
  bestSpotFor,
  customPlanItem,
  findItem,
  moveItem,
  nudgeItem,
  poiPlanItem,
  removeDay,
  removeItem,
  renamePlan,
  setDayNote,
  swapPoi,
  updateItem,
} from "@/lib/itinerary/edit";
import { orderedItems, scheduleTrip } from "@/lib/itinerary/engine";
import { readEvents, type GenerateEvent } from "@/lib/itinerary/events";
import { buildIcs, foldLine, googleCalendarUrl, icsEscape } from "@/lib/itinerary/ics";
import { JsonArrayStreamer } from "@/lib/itinerary/json-stream";
import { isRiskyText, safeText } from "@/lib/itinerary/notes";
import { pdfText } from "@/lib/itinerary/pdf";
import { parseItineraryLimits, DEFAULT_ITINERARY_LIMITS } from "@/lib/itinerary/quota";
import { repairPlan } from "@/lib/itinerary/repair";
import { MAX_ITEMS_PER_DAY, MAX_TRIP_DAYS, tripPlanSchema } from "@/lib/itinerary/schema";
import { dayLabel, inputsLines, quoteText, shareText, travellersText } from "@/lib/itinerary/share";
import { HL, NL, PB, POI, inputs, makeCatalog, note, plan, poiAt, transferAt, transferBetween } from "./itinerary-fixtures";

const catalog = makeCatalog();
const names = (p: ReturnType<typeof plan>, day: number) => orderedItems(p.days[day]!.items).map((i) => i.title);

/* ---- edits ----------------------------------------------------------------- */

describe("plan edits", () => {
  it("adds at the end of a slot, in slot order", () => {
    const p = plan([[poiAt(POI.cellular, "morning"), poiAt(POI.show, "evening")]]);
    const next = addItem(p, 0, poiPlanItem(POI.corbyns, "afternoon"))!;
    expect(names(next, 0)).toEqual(["Cellular Jail", "Corbyn's Cove", "Light and Sound Show"]);
    expect(p.days[0]!.items).toHaveLength(2); // the original is untouched
  });

  it("refuses to add to a full day", () => {
    const full = plan([Array.from({ length: MAX_ITEMS_PER_DAY }, (_, i) => note(`n${i}`, "morning"))]);
    expect(addItem(full, 0, note("one more", "evening"))).toBeNull();
  });

  it("moves within a slot and across days, dropping the engine snapshot", () => {
    const a = poiAt(POI.cellular, "morning", { start_time: "09:00", duration_min: 90 });
    const b = poiAt(POI.corbyns, "morning");
    const c = poiAt(POI.radhanagar, "afternoon");
    const p = plan([[a, b], [c]]);

    const reordered = moveItem(p, b.id, 0, "morning", 0)!;
    expect(names(reordered, 0)).toEqual(["Corbyn's Cove", "Cellular Jail"]);

    const across = moveItem(p, a.id, 1, "afternoon", 0)!;
    expect(names(across, 0)).toEqual(["Corbyn's Cove"]);
    expect(names(across, 1)).toEqual(["Cellular Jail", "Radhanagar Beach"]);
    const moved = findItem(across, a.id)!.item;
    expect(moved.slot).toBe("afternoon");
    expect(moved).not.toHaveProperty("start_time");
    expect(moved).not.toHaveProperty("duration_min");
  });

  it("refuses a move into a full day but allows reordering a full day", () => {
    const fullItems = Array.from({ length: MAX_ITEMS_PER_DAY }, (_, i) => note(`n${i}`, "morning"));
    const extra = note("extra", "morning");
    const p = plan([fullItems, [extra]]);
    expect(moveItem(p, extra.id, 0, "morning", 0)).toBeNull();
    const reordered = moveItem(p, fullItems[5]!.id, 0, "morning", 0)!;
    expect(orderedItems(reordered.days[0]!.items)[0]!.title).toBe("n5");
  });

  it("nudges within a slot and across slot edges", () => {
    const a = poiAt(POI.cellular, "morning");
    const b = poiAt(POI.corbyns, "morning");
    const p = plan([[a, b]]);
    expect(names(nudgeItem(p, b.id, -1), 0)).toEqual(["Corbyn's Cove", "Cellular Jail"]);
    const down = nudgeItem(p, b.id, 1);
    expect(findItem(down, b.id)!.item.slot).toBe("afternoon");
    expect(nudgeItem(p, a.id, -1)).toBe(p); // already first
  });

  it("swaps a stop, keeping its slot and note", () => {
    const a = poiAt(POI.radhanagar, "afternoon", { notes: "Carry water" });
    const next = swapPoi(plan([[a]]), a.id, POI.kalapathar);
    const item = findItem(next, a.id)!.item;
    expect(item).toMatchObject({ type: "poi", poi_id: POI.kalapathar.id, title: "Kalapathar Beach", slot: "afternoon", notes: "Carry water" });
  });

  it("updates notes, removes items and renames", () => {
    const a = poiAt(POI.cellular, "morning");
    let p = plan([[a]]);
    p = updateItem(p, a.id, { notes: "  Go early  " });
    expect(findItem(p, a.id)!.item.notes).toBe("Go early");
    p = updateItem(p, a.id, { notes: "  " });
    expect(findItem(p, a.id)!.item).not.toHaveProperty("notes");
    expect(removeItem(p, a.id).days[0]!.items).toEqual([]);
    expect(renamePlan(p, "  My trip ").title).toBe("My trip");
    expect(renamePlan(p, "   ").title).toBe(p.title);
  });

  it("custom items get a fallback title and trimmed notes", () => {
    const item = customPlanItem("   ", "evening", "x".repeat(600));
    expect(item.title).toBe("Note");
    expect(item.notes).toHaveLength(500);
  });

  it("adds a day before the departure day by default, and removes days", () => {
    const p = plan([[note("arrive", "morning")], [note("leave", "morning")]]);
    const added = addDay(p)!;
    expect(added.days).toHaveLength(3);
    expect(added.days[1]!.items).toEqual([]);
    expect(added.days[2]!.items[0]!.title).toBe("leave");
    expect(addDay(p, 1)!.days[2]!.items).toEqual([]);

    expect(removeDay(added, 1)!.days).toHaveLength(2);
    expect(removeDay(plan([[]]), 0)).toBeNull(); // keep at least one day
    expect(addDay(plan(Array.from({ length: MAX_TRIP_DAYS }, () => [])))).toBeNull();
  });

  it("sets and clears a day note", () => {
    const p = setDayNote(plan([[]]), 0, "  Rest day ");
    expect(p.days[0]!.note).toBe("Rest day");
    expect(setDayNote(p, 0, "").days[0]).not.toHaveProperty("note");
  });

  it("suggests the least busy day on the stop's island, avoiding the last day", () => {
    const toHL = transferBetween(PB, HL, "ferry_govt");
    const back = transferBetween(HL, PB, "ferry_govt");
    const p = plan([
      [poiAt(POI.cellular, "morning")],
      [transferAt(toHL, "morning"), poiAt(POI.radhanagar, "afternoon")],
      [poiAt(POI.elephant, "morning"), poiAt(POI.kalapathar, "morning"), poiAt(POI.scubaHL, "afternoon")],
      [],
      [transferAt(back, "morning")],
    ]);
    const tripInputs = inputs({ placeIds: [PB.id, HL.id], days: 5 });
    const scheduled = scheduleTrip(p, tripInputs, catalog);
    // Day 4 (index 3) is spent on Havelock and is empty: the best fit.
    expect(bestSpotFor(p, scheduled, POI.snorkelHL)).toEqual({ dayIndex: 3, slot: "morning" });
    expect(bestSpotFor(p, scheduled, POI.chidiyatapu).slot).toBe("afternoon"); // sunset stop
  });
});

/* ---- calendar -------------------------------------------------------------- */

describe("calendar export", () => {
  const p = plan([[poiAt(POI.cellular, "morning"), poiAt(POI.show, "evening")], []]);

  it("escapes text values", () => {
    expect(icsEscape("a;b,c\\d\ne")).toBe("a\\;b\\,c\\\\d\\ne");
  });

  it("folds long lines at 75 octets without splitting characters", () => {
    const line = `DESCRIPTION:${"₹".repeat(40)}`;
    const folded = foldLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(parts.map((x, i) => (i === 0 ? x : x.slice(1))).join("")).toBe(line);
    expect(foldLine("SHORT")).toBe("SHORT");
  });

  it("needs a start date", () => {
    expect(buildIcs(p, inputs({ days: 2 }), catalog, { host: "example.test", now: new Date() })).toBeNull();
    expect(googleCalendarUrl(p, inputs({ days: 2 }), catalog)).toBeNull();
  });

  it("writes one all-day event per day with CRLF line endings", () => {
    const ics = buildIcs(p, inputs({ days: 2, startDate: "2027-01-04" }), catalog, {
      host: "example.test",
      now: new Date("2026-12-01T10:20:30Z"),
      url: "https://example.test/trip/abc",
    })!;
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replaceAll("\r\n", "")).not.toContain("\n");
    const unfolded = ics.replaceAll("\r\n ", "");
    expect(unfolded.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(unfolded).toContain("DTSTART;VALUE=DATE:20270104");
    expect(unfolded).toContain("DTEND;VALUE=DATE:20270105");
    expect(unfolded).toContain("DTSTART;VALUE=DATE:20270105");
    expect(unfolded).toContain("DTSTAMP:20261201T102030Z");
    expect(unfolded).toContain(`UID:${p.days[0]!.id}-0@example.test`);
    expect(unfolded).toContain("SUMMARY:Test trip: Day 1 – Cellular Jail\\, Light and Sound Show");
    expect(unfolded).toContain("Free day");
    expect(unfolded).toContain("URL:https://example.test/trip/abc");
  });

  it("links a Google Calendar event spanning the trip", () => {
    const url = new URL(googleCalendarUrl(p, inputs({ days: 2, startDate: "2027-01-04" }), catalog)!);
    expect(url.origin).toBe("https://calendar.google.com");
    expect(url.searchParams.get("dates")).toBe("20270104/20270106");
    expect(url.searchParams.get("details")).toContain("Day 1: Cellular Jail, Light and Sound Show");
  });
});

/* ---- share text ------------------------------------------------------------ */

describe("share text", () => {
  const p = plan([[poiAt(POI.cellular, "morning")], [transferAt(transferBetween(PB, HL, "ferry_govt"), "morning")], []]);

  it("labels days with dates when known", () => {
    expect(dayLabel({ startDate: null }, 0)).toBe("Day 1");
    expect(dayLabel({ startDate: "2027-01-04" }, 1)).toMatch(/^Day 2 \(Tue,? 5 Jan\)$/);
  });

  it("describes travellers", () => {
    expect(travellersText({ adults: 1, children: 0 })).toBe("1 adult");
    expect(travellersText({ adults: 2, children: 1 })).toBe("2 adults, 1 child");
    expect(travellersText({ adults: 2, children: 3 })).toBe("2 adults, 3 children");
  });

  it("lists each day and adds the link", () => {
    const text = shareText(p, inputs({ days: 3 }), catalog, "https://example.test/trip/abc");
    expect(text.split("\n")).toEqual([
      "Test trip",
      "",
      "Day 1: Cellular Jail",
      expect.stringMatching(/^Day 2: .*Port Blair.*Havelock Island/),
      "Day 3: Free day",
      "",
      "https://example.test/trip/abc",
    ]);
  });

  it("quote text carries the trip details with Rs amounts and no times or prices", () => {
    const tripInputs = inputs({ placeIds: [PB.id, HL.id], days: 3, budgetInr: 60000, month: 1, interests: ["beaches"], needs: ["kids"] });
    const lines = inputsLines(tripInputs, catalog);
    expect(lines[0]).toBe("Places: Port Blair and Havelock Island");
    expect(lines).toContain("Pace: Balanced");
    expect(lines.join("\n")).toContain("Rs 60,000");
    const text = quoteText(p, tripInputs, catalog);
    expect(text.startsWith("Hi! Please send me a quote for this trip.")).toBe(true);
    expect(text).not.toMatch(/₹|\d{1,2}:\d{2}/);
  });
});

/* ---- streaming ------------------------------------------------------------- */

describe("streaming", () => {
  it("pulls array elements out of chunked JSON", () => {
    const doc = JSON.stringify({ title: 'A "quoted" {title}', days: [{ day: 1, stops: [{ ref: "P1" }] }, { day: 2, stops: [] }], x: [9] });
    const streamer = new JsonArrayStreamer("days");
    const out: unknown[] = [];
    for (let i = 0; i < doc.length; i += 7) out.push(...streamer.push(doc.slice(i, i + 7)));
    expect(out).toEqual([{ day: 1, stops: [{ ref: "P1" }] }, { day: 2, stops: [] }]);
  });

  it("reads NDJSON events across chunk boundaries and skips bad lines", async () => {
    const day = plan([[note("hello", "morning")]]).days[0]!;
    const lines = [
      JSON.stringify({ type: "start", mode: "ai", aiStatus: "ok" }),
      "not json",
      JSON.stringify({ type: "day", index: 0, day }),
      JSON.stringify({ type: "day", index: 999, day }), // fails validation
      JSON.stringify({ type: "done", plan: plan([[]]), generatedBy: "greedy", aiStatus: "failed", notices: [] }),
    ].join("\n");
    const bytes = new TextEncoder().encode(lines);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 5) controller.enqueue(bytes.slice(i, i + 5));
        controller.close();
      },
    });
    const events: GenerateEvent[] = [];
    for await (const e of readEvents(body)) events.push(e);
    expect(events.map((e) => e.type)).toEqual(["start", "day", "done"]);
  });
});

/* ---- grounded AI ----------------------------------------------------------- */

describe("grounded AI plans", () => {
  const tripInputs = inputs({ placeIds: [PB.id, HL.id, NL.id], days: 6, interests: ["beaches"] });
  const c = buildCandidates(tripInputs, catalog);

  it("offers only chosen places' stops, under short references", () => {
    const placeIds = new Set([PB.id, HL.id, NL.id]);
    expect([...c.pois.keys()].every((k) => /^P\d+$/.test(k))).toBe(true);
    expect([...c.pois.values()].every((p) => placeIds.has(p.placeId))).toBe(true);
    expect([...c.pois.values()].some((p) => p.id === POI.caves.id)).toBe(false); // Baratang not chosen
    expect(c.route).toHaveLength(6);
  });

  it("never sends database ids to the model", () => {
    const prompt = buildPrompt(tripInputs, catalog, c);
    expect(prompt).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
    expect(prompt).toContain("Radhanagar Beach");
    expect(prompt).toContain("Plan 6 days.");
  });

  it("maps a mock answer to a valid plan and drops unknown references", () => {
    const ai = aiPlanSchema.parse(mockAiPlan(tripInputs, catalog, c));
    ai.days[0]!.stops.push({ ref: "P999", slot: "morning", note: "" }, { ref: "T999", slot: "evening", note: "" });
    const days = ai.days.map((d) => toPlanDay(d, c, catalog));
    const repaired = repairPlan(toTripPlan(ai, days, c, tripInputs, catalog), tripInputs, catalog);
    expect(tripPlanSchema.safeParse(repaired.plan).success).toBe(true);
    expect(repaired.plan.days).toHaveLength(6);
    const ids = new Set(catalog.pois.map((p) => p.id));
    for (const day of repaired.plan.days) {
      for (const item of day.items) if (item.type === "poi") expect(ids.has(item.poi_id)).toBe(true);
    }
  });

  it("drops risky AI notes and titles", () => {
    const ai = { title: "Entry costs ₹500", overview: "Beaches and history.", days: [] };
    const result = toTripPlan(ai, [], c, tripInputs, catalog);
    expect(result.title).toBe("6 days in Port Blair, Havelock Island and Neil Island");
    expect(result.summary).toBe("Beaches and history.");
    const day = toPlanDay({ day: 1, stops: [{ ref: "P1", slot: "morning", note: "Opens at 9am. Bring a hat." }] }, c, catalog);
    expect(day.items[0]!.notes).toBe("Bring a hat.");
  });
});

/* ---- text guards ----------------------------------------------------------- */

describe("text guards", () => {
  it("flags prices, times, distances, phone numbers and links", () => {
    for (const s of ["Costs Rs 200", "About 2 hours", "Ferry at 9:30", "12 km away", "Call +91 98765 43210", "See www.example.com", "Closed on 2nd Monday"]) {
      expect(isRiskyText(s), s).toBe(true);
    }
    expect(isRiskyText("Carry water and sunscreen.")).toBe(false);
  });

  it("keeps safe sentences within the limit", () => {
    expect(safeText("Bring a hat. It costs ₹50. Go early!", 200)).toBe("Bring a hat. Go early!");
    expect(safeText("Bring a hat. Go early!", 12)).toBe("Bring a hat.");
    expect(safeText("Costs ₹50.", 200)).toBeNull();
    expect(safeText(null, 10)).toBeNull();
  });

  it("reduces PDF text to what Helvetica can draw", () => {
    expect(pdfText("Entry ₹500 – ok ‐ “quote”")).toBe("Entry Rs 500 – ok - “quote”");
    expect(pdfText("हिन्दी Port Blair 🌴")).toBe(" Port Blair ");
  });

  it("parses itinerary limits with a safe default", () => {
    expect(parseItineraryLimits({ guest_per_hour: 2, user_per_hour: 0 })).toEqual({ guestPerHour: 2, userPerHour: 0 });
    expect(parseItineraryLimits({ guest_per_hour: -1, user_per_hour: 5 })).toEqual(DEFAULT_ITINERARY_LIMITS);
    expect(parseItineraryLimits(null)).toEqual(DEFAULT_ITINERARY_LIMITS);
  });
});
