import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient } from "@/lib/admin/content";
import { fillDays, insightsSchema, percent, type SearchInsights } from "@/lib/admin/insights";
import { requireRole } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";

/*
 * /admin/insights (spec §11): what visitors search for, and what finds
 * nothing (the best list of pages to write next). Queries are already
 * scrubbed of personal details when they are logged.
 */

export const metadata: Metadata = { title: "Search insights" };

const PERIODS = [7, 30, 90];
const AI_LABELS: Record<string, string> = {
  ok: "Answered",
  cached: "Answered from cache",
  timeout: "Timed out (results only)",
  error: "Failed (results only)",
  rate_limited: "Rate limited (results only)",
  disabled: "AI answers off",
};

export default function InsightsPage({ searchParams }: PageProps<"/admin/insights">) {
  return (
    <div className="max-w-6xl space-y-6">
      <h1 className="text-2xl font-bold">Search insights</h1>
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <Insights searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Insights({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole(["editor"], routes.adminInsights);
  const sp = await searchParams;
  const days = PERIODS.includes(Number(sp.days)) ? Number(sp.days) : 30;
  const supabase = await editorClient();
  const { data, error } = await supabase.rpc("admin_search_insights", { p_days: days, p_limit: 50 });
  if (error) throw new Error(error.message);
  const insights = insightsSchema.parse(data);
  const { totals } = insights;

  return (
    <div className="space-y-8">
      <nav aria-label="Period" className="flex gap-1 text-sm">
        {PERIODS.map((d) => (
          <Link
            key={d}
            href={`${routes.adminInsights}?days=${d}`}
            aria-current={d === days ? "page" : undefined}
            className={d === days ? "rounded-lg bg-ink px-3 py-1.5 font-semibold text-white" : "rounded-lg bg-white px-3 py-1.5 font-semibold hover:bg-muted"}
          >
            Last {d} days
          </Link>
        ))}
      </nav>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Searches" value={totals.searches.toLocaleString("en-IN")} />
        <Stat label="Visitors searching" value={totals.sessions.toLocaleString("en-IN")} note="Distinct sessions per day" />
        <Stat label="Found nothing" value={percent(totals.zero_results, totals.searches)} note={`${totals.zero_results.toLocaleString("en-IN")} searches`} />
        <Stat label="Clicked a result" value={percent(totals.clicks, totals.searches)} />
        <Stat label="Average response" value={totals.avg_latency_ms != null ? `${totals.avg_latency_ms.toLocaleString("en-IN")} ms` : "–"} />
      </dl>

      <DailyChart daily={fillDays(insights.daily, days)} />

      <div className="grid gap-8 lg:grid-cols-2">
        <QueryTable
          title="Top searches"
          caption="Most frequent searches"
          empty="No searches in this period."
          rows={insights.top.map((t) => ({
            query: t.query,
            cells: [t.searches, t.avg_results ?? "–", percent(t.clicks, t.searches)],
            lastSeen: t.last_seen,
          }))}
          headers={["Searches", "Avg. results", "Clicked"]}
        />
        <QueryTable
          title="Searches that found nothing"
          caption="Searches with no results: ideas for new pages or synonyms"
          note="Each one is a page to write, or words to add to an existing page."
          empty="Every search found something."
          rows={insights.zero.map((z) => ({ query: z.query, cells: [z.searches, z.sessions], lastSeen: z.last_seen }))}
          headers={["Searches", "Visitors"]}
        />
      </div>

      {Object.keys(insights.ai).length ? (
        <section aria-labelledby="ai-heading" className="rounded-xl border bg-white p-4">
          <h2 id="ai-heading" className="font-semibold">
            AI answers
          </h2>
          <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
            {Object.entries(insights.ai)
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => (
                <li key={k} className="flex justify-between gap-4 border-b py-1 last:border-0">
                  <span>{AI_LABELS[k] ?? k}</span>
                  <span className="tabular-nums">{v.toLocaleString("en-IN")}</span>
                </li>
              ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border bg-white p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
      {note ? <dd className="text-xs text-muted-foreground">{note}</dd> : null}
    </div>
  );
}

/** Searches per day: one series, so no legend; hover a bar for its numbers; the table is the accessible view. */
function DailyChart({ daily }: { daily: SearchInsights["daily"] }) {
  const max = Math.max(1, ...daily.map((d) => d.searches));
  const W = 720;
  const H = 160;
  const slot = W / daily.length;
  const bar = Math.min(24, Math.max(2, slot - 2));
  const r = Math.min(4, bar / 2);
  const label = (day: string) => formatDate(`${day}T00:00:00+05:30`);
  return (
    <section aria-labelledby="daily-heading" className="rounded-xl border bg-white p-4">
      <h2 id="daily-heading" className="font-semibold">
        Searches per day
      </h2>
      <svg viewBox={`0 0 ${W} ${H + 20}`} className="mt-3 h-auto w-full" role="img" aria-label={`Searches per day, highest ${max}`}>
        <line x1={0} x2={W} y1={H} y2={H} stroke="currentColor" className="text-border" strokeWidth={1} />
        <text x={0} y={10} className="fill-muted-foreground text-[10px]">
          {max.toLocaleString("en-IN")}
        </text>
        {daily.map((d, i) => {
          const h = (d.searches / max) * (H - 16);
          const x = i * slot + (slot - bar) / 2;
          const y = H - h;
          return (
            <g key={d.day}>
              {/* Hit target: the whole column, taller than the bar. */}
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent">
                <title>{`${label(d.day)}: ${d.searches} searches, ${d.zero_results} found nothing`}</title>
              </rect>
              {h > 0 ? (
                <path
                  d={`M${x},${H} V${y + r} Q${x},${y} ${x + r},${y} H${x + bar - r} Q${x + bar},${y} ${x + bar},${y + r} V${H} Z`}
                  className="pointer-events-none fill-lagoon"
                />
              ) : null}
            </g>
          );
        })}
        <text x={0} y={H + 16} className="fill-muted-foreground text-[10px]">
          {label(daily[0]!.day)}
        </text>
        <text x={W} y={H + 16} textAnchor="end" className="fill-muted-foreground text-[10px]">
          {label(daily.at(-1)!.day)}
        </text>
      </svg>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
        <table className="mt-2 w-full max-w-md text-sm">
          <thead className="text-left">
            <tr>
              <th scope="col" className="py-1 font-semibold">
                Day
              </th>
              <th scope="col" className="py-1 text-right font-semibold">
                Searches
              </th>
              <th scope="col" className="py-1 text-right font-semibold">
                Found nothing
              </th>
            </tr>
          </thead>
          <tbody>
            {daily.map((d) => (
              <tr key={d.day} className="border-t">
                <td className="py-1">{label(d.day)}</td>
                <td className="py-1 text-right tabular-nums">{d.searches}</td>
                <td className="py-1 text-right tabular-nums">{d.zero_results}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

function QueryTable({
  title,
  caption,
  note,
  empty,
  headers,
  rows,
}: {
  title: string;
  caption: string;
  note?: string;
  empty: string;
  headers: string[];
  rows: Array<{ query: string; cells: Array<string | number>; lastSeen: string }>;
}) {
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                <th scope="col" className="p-2 font-semibold">
                  Search
                </th>
                {headers.map((h) => (
                  <th key={h} scope="col" className="p-2 text-right font-semibold">
                    {h}
                  </th>
                ))}
                <th scope="col" className="p-2 text-right font-semibold">
                  Last
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.query} className="border-b last:border-0">
                  <td className="p-2">
                    <Link href={`${routes.search}?q=${encodeURIComponent(r.query)}`} target="_blank" rel="noopener" className="hover:underline">
                      {r.query}
                    </Link>
                  </td>
                  {r.cells.map((c, i) => (
                    <td key={i} className="p-2 text-right tabular-nums">
                      {c}
                    </td>
                  ))}
                  <td className="p-2 text-right whitespace-nowrap text-muted-foreground">{formatDate(r.lastSeen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
