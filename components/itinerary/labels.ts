/**
 * Wording for engine output in the editor. Planning allowances are always
 * labelled as such, so an unverified duration never reads like a fact.
 */
import { formatClock, type CostRange, type ScheduledItem } from "@/lib/itinerary/engine";

/** 150 -> "2 h 30 min", 45 -> "45 min" */
export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function timingLabel(s: ScheduledItem | undefined): string | null {
  if (!s) return null;
  if (s.anchor === "sunrise") return "At sunrise";
  if (s.startMin == null) return null;
  return `${s.anchor === "sunset" ? "For sunset, " : ""}about ${formatClock(s.startMin)}`;
}

export function durationLabel(s: ScheduledItem | undefined): string | null {
  if (!s || s.missing) return null;
  if (s.mode) {
    const crossing = s.durationVerified ? `about ${formatMinutes(s.durationMin)}` : "crossing time not yet verified";
    return s.bufferMin > 0 ? `${crossing} · be there ${s.bufferMin} min early` : crossing;
  }
  if (s.category) {
    return s.durationVerified ? `about ${formatMinutes(s.durationMin)}` : `allow ${formatMinutes(s.durationMin)} (planning estimate)`;
  }
  return null;
}

export function travelLabel(s: ScheduledItem | undefined): string | null {
  if (!s || s.travelMin == null) return null;
  return s.travelKind === "estimate" ? `about ${s.travelMin} min to get there` : `allow ${s.travelMin} min to get there`;
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** "₹500–₹1,500 per person", or null when nothing has a verified price. */
export function costLabel(cost: CostRange): string | null {
  if (cost.priced === 0) return null;
  return cost.min === cost.max ? `${inr.format(cost.min)} per person` : `${inr.format(cost.min)}–${inr.format(cost.max)} per person`;
}

export const formatInr = (n: number) => inr.format(n);
