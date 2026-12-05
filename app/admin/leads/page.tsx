import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient } from "@/lib/admin/content";
import { LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, LEAD_STATUSES, leadFilters, leadQuery, snapshotTitle, travelWhen } from "@/lib/admin/leads";
import { requireRole } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

/* /admin/leads (spec §11): the inbox of quote requests and enquiries. Admins only. */

export const metadata: Metadata = { title: "Leads" };

const STATUS_STYLE: Record<string, string> = {
  new: "bg-coral text-white",
  contacted: "bg-amber-50 text-amber-800",
  quoted: "bg-lagoon-50 text-lagoon-700",
  won: "bg-lagoon-700 text-white",
  lost: "bg-muted text-muted-foreground",
};

export default function LeadsPage({ searchParams }: PageProps<"/admin/leads">) {
  return (
    <div className="max-w-6xl space-y-6">
      <h1 className="text-2xl font-bold">Leads</h1>
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <Inbox searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Inbox({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole(["admin"], routes.adminLeads);
  const filters = leadFilters(await searchParams);
  const supabase = await editorClient();
  const [{ data, error }, counts] = await Promise.all([
    leadQuery(supabase, filters, 300),
    Promise.all(LEAD_STATUSES.map((s) => supabase.from("leads").select("id", { count: "exact", head: true }).eq("status", s))),
  ]);
  if (error) throw new Error(error.message);
  const exportQuery = new URLSearchParams({ ...(filters.status ? { status: filters.status } : {}), ...(filters.q ? { q: filters.q } : {}) }).toString();
  const tab = (status: string | null, label: string, n?: number | null) => (
    <Link
      key={status ?? "all"}
      href={`${routes.adminLeads}${status ? `?status=${status}` : ""}`}
      aria-current={filters.status === status ? "page" : undefined}
      className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", filters.status === status ? "bg-ink text-white" : "bg-white hover:bg-muted")}
    >
      {label}
      {n ? <span className="ml-1.5 text-xs font-normal">({n})</span> : null}
    </Link>
  );

  return (
    <div className="space-y-4">
      <nav aria-label="Lead status" className="flex flex-wrap gap-1">
        {tab(null, "All")}
        {LEAD_STATUSES.map((s, i) => tab(s, LEAD_STATUS_LABELS[s], counts[i]?.count))}
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form role="search" className="flex gap-2">
          {filters.status ? <input type="hidden" name="status" value={filters.status} /> : null}
          <label className="text-sm">
            <span className="sr-only">Search leads</span>
            <input name="q" defaultValue={filters.q} placeholder="Name, email or phone" className="rounded-lg border bg-white px-3 py-2 text-sm" />
          </label>
          <button type="submit" className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold hover:bg-muted">
            Search
          </button>
        </form>
        <a
          href={`${routes.adminLeadsExport}${exportQuery ? `?${exportQuery}` : ""}`}
          className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold hover:bg-muted"
          download
        >
          Export CSV
        </a>
      </div>

      {data.length === 0 ? (
        <p className="rounded-xl border bg-white p-6 text-sm text-muted-foreground">No leads here.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-sm">
            <caption className="sr-only">Leads, newest first</caption>
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                <th scope="col" className="p-3 font-semibold">
                  Received
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Traveller
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Trip
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Source
                </th>
                <th scope="col" className="p-3 font-semibold">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((l) => {
                const when = travelWhen(l);
                const title = snapshotTitle(l.trip_snapshot);
                return (
                  <tr key={l.id} className="border-b align-top last:border-0">
                    <td className="p-3 whitespace-nowrap text-muted-foreground">{formatDate(l.created_at)}</td>
                    <td className="p-3">
                      <Link href={routes.adminLead(l.id)} className="font-medium text-lagoon-700 hover:underline">
                        {l.anonymised_at ? "(anonymised)" : l.name}
                      </Link>
                      {!l.anonymised_at ? <span className="block text-xs text-muted-foreground">{l.email}</span> : null}
                    </td>
                    <td className="p-3">
                      {title ? <span className="block">{title}</span> : null}
                      <span className="text-xs text-muted-foreground">
                        {[l.days ? `${l.days} days` : null, `${l.adults + l.children} travellers`, when].filter(Boolean).join(" · ")}
                      </span>
                    </td>
                    <td className="p-3 text-muted-foreground">{LEAD_SOURCE_LABELS[l.source]}</td>
                    <td className="p-3">
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", STATUS_STYLE[l.status])}>{LEAD_STATUS_LABELS[l.status]}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
