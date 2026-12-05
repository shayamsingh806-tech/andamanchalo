/**
 * Calendar exports for a trip with a start date: an .ics file (one all-day
 * event per day, RFC 5545) and a Google Calendar link for the whole trip.
 *
 * All-day events on purpose: times in a plan are planning estimates, not
 * bookings, so they go in the description rather than the event time.
 */
import type { PlannerCatalog } from "./catalog";
import { formatClock, orderedItems, type ScheduledTrip } from "./engine";
import { itemName } from "./share";
import { dayDate, type TripInputs, type TripPlan } from "./schema";

const ymd = (date: Date) => date.toISOString().slice(0, 10).replaceAll("-", "");

/** Escape TEXT values (RFC 5545 §3.3.11). */
export function icsEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold lines longer than 75 octets (RFC 5545 §3.1), without splitting a UTF-8 character. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    // Continuation lines start with a space, which counts towards their 75.
    const limit = parts.length === 0 ? 75 : 74;
    if (size + bytes > limit) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

function dayDescription(
  plan: TripPlan,
  index: number,
  catalog: PlannerCatalog,
  scheduled: ScheduledTrip | null,
): string {
  const day = plan.days[index]!;
  const timed = new Map(scheduled?.days[index]?.items.map((s) => [s.item.id, s]) ?? []);
  const lines = orderedItems(day.items).map((item) => {
    const s = timed.get(item.id);
    const when = s?.anchor === "sunrise" ? "Sunrise" : s?.startMin != null ? `About ${formatClock(s.startMin)}` : null;
    const note = item.notes ? ` (${item.notes})` : "";
    return `${when ? `${when}: ` : ""}${itemName(item, catalog)}${note}`;
  });
  if (day.note) lines.push("", day.note);
  if (lines.length === 0) lines.push("Free day");
  lines.push("", "Times are planning estimates. Check opening hours and ferry timings before you go.");
  return lines.join("\n");
}

export interface IcsOptions {
  /** Shared or builder link added to each event. */
  url?: string | null;
  /** Host used in event UIDs. */
  host: string;
  /** DTSTAMP; pass the current time. */
  now: Date;
  scheduled?: ScheduledTrip | null;
}

/** The trip as an .ics calendar, or null without a start date. */
export function buildIcs(plan: TripPlan, inputs: TripInputs, catalog: PlannerCatalog, options: IcsOptions): string | null {
  if (!inputs.startDate) return null;
  const stamp = `${options.now.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${options.host}//Itinerary builder//EN`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(plan.title)}`,
  ];
  plan.days.forEach((day, i) => {
    const date = dayDate(inputs, i)!;
    const next = dayDate(inputs, i + 1)!;
    const names = orderedItems(day.items).map((item) => itemName(item, catalog));
    const summary = `${plan.title}: Day ${i + 1}${names.length > 0 ? ` – ${names.slice(0, 3).join(", ")}` : ""}`;
    let description = dayDescription(plan, i, catalog, options.scheduled ?? null);
    if (options.url) description += `\n\n${options.url}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${day.id}-${i}@${options.host}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(date)}`,
      `DTEND;VALUE=DATE:${ymd(next)}`,
      `SUMMARY:${icsEscape(summary.slice(0, 200))}`,
      `DESCRIPTION:${icsEscape(description)}`,
      ...(options.url ? [`URL:${options.url}`] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  });
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}

/** Google Calendar "add event" link spanning the whole trip, or null without a start date. */
export function googleCalendarUrl(plan: TripPlan, inputs: TripInputs, catalog: PlannerCatalog, url?: string | null): string | null {
  if (!inputs.startDate) return null;
  const start = dayDate(inputs, 0)!;
  const end = dayDate(inputs, plan.days.length)!;
  const outline = plan.days
    .map((day, i) => {
      const names = orderedItems(day.items).map((item) => itemName(item, catalog));
      return `Day ${i + 1}: ${names.length > 0 ? names.join(", ") : "Free day"}`;
    })
    .join("\n");
  const details = `${outline}${url ? `\n\n${url}` : ""}`.slice(0, 1500);
  const params = new URLSearchParams({ action: "TEMPLATE", text: plan.title, dates: `${ymd(start)}/${ymd(end)}`, details });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
