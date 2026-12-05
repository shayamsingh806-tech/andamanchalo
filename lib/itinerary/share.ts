/**
 * Plain-text versions of a trip for WhatsApp, copy/paste and quote requests.
 * Pure functions (browser and server): no times or prices are added here,
 * only what the traveller planned, so nothing unverified leaks into a
 * message.
 */
import { lookup, transferTitle, type PlannerCatalog } from "./catalog";
import { orderedItems } from "./engine";
import { listNames } from "./greedy";
import {
  BUDGET_LABELS,
  INTEREST_LABELS,
  NEED_LABELS,
  PACE_LABELS,
  TRAVELLER_LABELS,
  dayDate,
  type PlanItem,
  type TripInputs,
  type TripPlan,
} from "./schema";

const weekdayDate = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const monthYear = new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "UTC" });

/** "Mon, 4 Jan" when the trip has a start date. */
export function dayLabel(inputs: Pick<TripInputs, "startDate">, index: number): string {
  const date = dayDate(inputs, index);
  return date ? `Day ${index + 1} (${weekdayDate.format(date)})` : `Day ${index + 1}`;
}

/** The name shown for an item (falls back to the catalog for old drafts). */
export function itemName(item: PlanItem, catalog: PlannerCatalog): string {
  const { poi, transfer, place } = lookup(catalog);
  if (item.type === "poi") return poi.get(item.poi_id)?.name ?? item.title ?? "A stop";
  if (item.type === "transfer") {
    const t = transfer.get(item.transfer_route_id);
    return t ? transferTitle(t, place) : (item.title ?? "A transfer");
  }
  return item.title;
}

/** "2 adults, 1 child" */
export function travellersText(inputs: Pick<TripInputs, "adults" | "children">): string {
  const adults = `${inputs.adults} adult${inputs.adults === 1 ? "" : "s"}`;
  if (inputs.children === 0) return adults;
  return `${adults}, ${inputs.children} child${inputs.children === 1 ? "" : "ren"}`;
}

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** One line per trip detail the traveller chose. */
export function inputsLines(inputs: TripInputs, catalog: PlannerCatalog): string[] {
  const { place } = lookup(catalog);
  const places = inputs.placeIds.map((id) => place.get(id)?.name).filter((n): n is string => Boolean(n));
  const when = inputs.startDate
    ? `From ${weekdayDate.format(new Date(`${inputs.startDate}T00:00:00Z`))}`
    : inputs.month
      ? `In ${monthYear.format(new Date(Date.UTC(2000, inputs.month - 1, 1)))}`
      : "Dates not fixed yet";
  const lines = [
    `Places: ${listNames(places) || "not chosen yet"}`,
    `When: ${when}, ${inputs.days} day${inputs.days === 1 ? "" : "s"}`,
    `Travellers: ${travellersText(inputs)} (${TRAVELLER_LABELS[inputs.travellerType]})`,
  ];
  const budget = [
    inputs.budgetLevel ? BUDGET_LABELS[inputs.budgetLevel] : null,
    inputs.budgetInr != null ? `about Rs ${inr.format(inputs.budgetInr)} in total` : null,
  ].filter(Boolean);
  if (budget.length > 0) lines.push(`Budget: ${budget.join(", ")}`);
  lines.push(`Pace: ${PACE_LABELS[inputs.pace]}`);
  if (inputs.interests.length > 0) lines.push(`Interests: ${inputs.interests.map((i) => INTEREST_LABELS[i]).join(", ")}`);
  if (inputs.needs.length > 0) lines.push(`Please note: ${inputs.needs.map((n) => NEED_LABELS[n]).join(", ")}`);
  return lines;
}

/** Day-by-day lines: "Day 1 (Mon, 4 Jan): Arrive in Port Blair, Corbyn's Cove, ..." */
export function dayLines(plan: TripPlan, inputs: TripInputs, catalog: PlannerCatalog): string[] {
  return plan.days.map((day, i) => {
    const names = orderedItems(day.items).map((item) => itemName(item, catalog));
    return `${dayLabel(inputs, i)}: ${names.length > 0 ? names.join(", ") : "Free day"}`;
  });
}

/** For WhatsApp "share with friends" and the copy button. */
export function shareText(plan: TripPlan, inputs: TripInputs, catalog: PlannerCatalog, url?: string | null): string {
  const parts = [plan.title, "", ...dayLines(plan, inputs, catalog)];
  if (url) parts.push("", url);
  return parts.join("\n");
}

/** For "Get this trip quoted" on WhatsApp: the request plus the plan. */
export function quoteText(plan: TripPlan, inputs: TripInputs, catalog: PlannerCatalog, url?: string | null): string {
  const parts = [
    "Hi! Please send me a quote for this trip.",
    "",
    `*${plan.title}*`,
    ...inputsLines(inputs, catalog),
    "",
    ...dayLines(plan, inputs, catalog),
  ];
  if (url) parts.push("", url);
  return parts.join("\n");
}
