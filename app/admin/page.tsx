import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/ui/loading";
import { CONTENT_TYPE_INFO, CONTENT_TYPES, type ContentType } from "@/lib/admin/entities";
import { requireRole } from "@/lib/auth/session";
import { getQueueCounts } from "@/lib/moderation/queue";
import { routes } from "@/lib/routes";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

/** Admin home: what needs attention, for the signed-in user's roles. */
export default function AdminHome() {
  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <Suspense fallback={<LoadingBlock className="mt-6 h-64 w-full" />}>
        <Dashboard />
      </Suspense>
    </div>
  );
}

function Card({ href, title, children }: { href: string; title: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="block rounded-xl border bg-white p-5 hover:border-lagoon">
      <p className="font-semibold">{title}</p>
      <div className="mt-1 text-sm text-muted-foreground">{children}</div>
    </Link>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function Dashboard() {
  const { roles } = await requireRole(["editor", "moderator"]);
  const isAdmin = roles.includes("admin");
  const isEditor = isAdmin || roles.includes("editor");
  const isModerator = isAdmin || roles.includes("moderator");
  const supabase = (await getServerSupabase())!;

  const [queue, content, stale, leads, insights] = await Promise.all([
    isModerator || isEditor ? getQueueCounts(supabase) : null,
    isEditor ? contentCounts() : null,
    isEditor ? supabase.rpc("admin_stale_content", { p_months: 6 }).then((r) => r.data?.length ?? null) : null,
    isAdmin
      ? supabase.from("leads").select("id", { count: "exact", head: true }).eq("status", "new").then((r) => r.count ?? 0)
      : null,
    isEditor ? supabase.rpc("admin_search_insights", { p_days: 7, p_limit: 1 }).then((r) => r.data as InsightTotals | null) : null,
  ]);

  async function contentCounts() {
    const rows = await Promise.all(
      CONTENT_TYPES.filter((t) => t !== "author").map(async (t) => {
        const info = CONTENT_TYPE_INFO[t];
        let q = supabase.from(info.table as "destinations").select("status");
        if (info.kind) q = q.eq("kind" as never, info.kind as never);
        const { data } = await q;
        const by = { draft: 0, in_review: 0, published: 0, archived: 0 };
        for (const r of data ?? []) by[r.status] += 1;
        return [t, by] as const;
      }),
    );
    return rows;
  }

  const waiting = queue ? queue.reviews + queue.stories + queue.reports : 0;

  return (
    <div className="mt-6 space-y-8">
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Needs attention">
        {queue ? (
          <Card href={routes.moderation} title="Moderation queue">
            {waiting === 0
              ? "Nothing waiting."
              : `${plural(queue.reviews, "review", "reviews")} and ${plural(queue.stories, "story", "stories")} waiting, ${plural(queue.reports, "open report", "open reports")}.`}
          </Card>
        ) : null}
        {leads != null ? (
          <Card href={`${routes.adminLeads}?status=new`} title="New leads">
            {leads === 0 ? "No new enquiries." : `${plural(leads, "enquiry", "enquiries")} not contacted yet.`}
          </Card>
        ) : null}
        {stale != null ? (
          <Card href={routes.adminStale} title="Stale facts">
            {stale === 0 ? "Every fact was verified in the last 6 months." : `${plural(stale, "fact needs", "facts need")} checking (never verified, flagged, or older than 6 months).`}
          </Card>
        ) : null}
        {insights ? (
          <Card href={routes.adminInsights} title="Search, last 7 days">
            {plural(insights.totals.searches, "search", "searches")}, {plural(insights.totals.zero_results, "with no results", "with no results")}.
          </Card>
        ) : null}
      </section>

      {content ? (
        <section aria-labelledby="content-heading">
          <h2 id="content-heading" className="text-lg font-semibold">
            Content
          </h2>
          <div className="mt-3 overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="px-4 py-2 font-semibold">Type</th>
                  <th className="px-4 py-2 font-semibold">Published</th>
                  <th className="px-4 py-2 font-semibold">In review</th>
                  <th className="px-4 py-2 font-semibold">Drafts</th>
                </tr>
              </thead>
              <tbody>
                {content.map(([t, by]) => (
                  <tr key={t} className="border-t">
                    <td className="px-4 py-2">
                      <Link href={routes.adminContent(t)} className="font-medium text-lagoon-700 hover:underline">
                        {CONTENT_TYPE_INFO[t as ContentType].plural}
                      </Link>
                    </td>
                    <td className="px-4 py-2">{by.published}</td>
                    <td className="px-4 py-2">
                      {by.in_review ? (
                        <Link href={`${routes.adminContent(t)}?status=in_review`} className="font-semibold text-coral-700 hover:underline">
                          {by.in_review}
                        </Link>
                      ) : (
                        0
                      )}
                    </td>
                    <td className="px-4 py-2">{by.draft}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <p className="text-sm text-muted-foreground">Your roles: {roles.filter((r) => r !== "user").join(", ") || "none"}</p>
    </div>
  );
}

interface InsightTotals {
  totals: { searches: number; zero_results: number };
}
