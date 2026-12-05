import { z } from "zod";

/** The admin_search_insights() result (see the Phase 6 migration). */

const n = z.coerce.number();
export const insightsSchema = z.object({
  since: z.string(),
  totals: z.object({ searches: n, sessions: n, zero_results: n, clicks: n, avg_latency_ms: n.nullable() }),
  ai: z.record(z.string(), n),
  top: z.array(z.object({ query: z.string(), searches: n, sessions: n, avg_results: n.nullable(), clicks: n, last_seen: z.string() })),
  zero: z.array(z.object({ query: z.string(), searches: n, sessions: n, last_seen: z.string() })),
  daily: z.array(z.object({ day: z.string(), searches: n, zero_results: n })),
});
export type SearchInsights = z.infer<typeof insightsSchema>;

/** Every day in the period, with 0 for days without searches (the RPC skips them). */
export function fillDays(daily: SearchInsights["daily"], days: number, today = new Date()): SearchInsights["daily"] {
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const out: SearchInsights["daily"] = [];
  // Dates are in India time, like the RPC's grouping.
  const ist = new Date(today.getTime() + 5.5 * 3600_000);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - i)).toISOString().slice(0, 10);
    out.push(byDay.get(d) ?? { day: d, searches: 0, zero_results: 0 });
  }
  return out;
}

export const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");
