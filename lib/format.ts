/**
 * Display formatting (en-IN, India Standard Time). Pure functions of their
 * input, so they are safe inside cached and statically rendered components.
 */
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

/** "4 Dec 2026" */
export function formatDate(iso: string | Date): string {
  return dateFormat.format(typeof iso === "string" ? new Date(iso) : iso);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
export const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/** 1 -> "Jan" */
export const monthShort = (m: number) => MONTHS[m - 1] ?? String(m);
/** 1 -> "January" */
export const monthLong = (m: number) => MONTHS_LONG[m - 1] ?? String(m);

/** 90 -> "1.5 h", 45 -> "45 min", (60, 120) -> "1–2 h" */
export function formatDuration(min: number | null, max?: number | null): string | null {
  if (min == null && max == null) return null;
  const fmt = (m: number) => (m < 60 ? `${m} min` : `${+(m / 60).toFixed(1)} h`);
  if (min != null && max != null && max !== min) {
    if (min >= 60 && max >= 60) return `${+(min / 60).toFixed(1)}–${+(max / 60).toFixed(1)} h`;
    return `${fmt(min)}–${fmt(max)}`;
  }
  return fmt((min ?? max)!);
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** (500, 1500) -> "₹500–₹1,500"; 0 -> "Free" */
export function formatPriceRange(min: number | null, max: number | null): string | null {
  if (min == null && max == null) return null;
  if (min === 0 && (max == null || max === 0)) return "Free";
  if (min != null && max != null && max !== min) return `${inr.format(min)}–${inr.format(max)}`;
  return inr.format((min ?? max)!);
}
