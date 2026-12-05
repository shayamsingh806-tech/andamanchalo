import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LeadNoteForm, LeadStatusForm } from "@/components/admin/ops/lead-forms";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient } from "@/lib/admin/content";
import { LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, travelWhen } from "@/lib/admin/leads";
import { requireRole } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { getPlannerCatalog } from "@/lib/itinerary/catalog.server";
import { BUDGET_LABELS, tripInputsSchema, tripPlanSchema } from "@/lib/itinerary/schema";
import { dayLines, inputsLines } from "@/lib/itinerary/share";
import { TRAVELLER_TYPE_LABELS } from "@/lib/reviews/schema";
import { routes } from "@/lib/routes";
import { whatsappLink } from "@/lib/site";

/* /admin/leads/<id>: one lead, its trip, status and contact history. Admins only. */

export const metadata: Metadata = { title: "Lead" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVITY_LABELS: Record<string, string> = {
  status_change: "Status changed",
  note: "Note",
  email: "Emailed",
  whatsapp: "WhatsApp",
  call: "Called",
};

export default function LeadPage({ params }: PageProps<"/admin/leads/[id]">) {
  return (
    <div className="max-w-5xl">
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <Lead params={params} />
      </Suspense>
    </div>
  );
}

async function Lead({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireRole(["admin"], routes.adminLead(id));
  const supabase = await editorClient();
  const [{ data: lead, error }, { data: activity }] = await Promise.all([
    supabase.from("leads").select("*").eq("id", id).maybeSingle(),
    supabase.from("lead_activities").select("id, actor_id, kind, from_status, to_status, note, created_at").eq("lead_id", id).order("created_at", { ascending: false }),
  ]);
  if (error) throw new Error(error.message);
  if (!lead) notFound();

  const actorIds = [...new Set((activity ?? []).map((a) => a.actor_id).filter((x): x is string => Boolean(x)))];
  const { data: actors } = actorIds.length ? await supabase.from("profiles").select("id, display_name").in("id", actorIds) : { data: [] };
  const actorName = new Map((actors ?? []).map((a) => [a.id, a.display_name]));

  // A quote request carries a frozen copy of the planned trip.
  const snap = lead.trip_snapshot as { inputs?: unknown; plan?: unknown } | null;
  const inputs = tripInputsSchema.safeParse(snap?.inputs);
  const plan = tripPlanSchema.safeParse(snap?.plan);
  const catalog = inputs.success && plan.success ? await getPlannerCatalog() : null;

  const anonymised = Boolean(lead.anonymised_at);
  const wa = lead.whatsapp_opt_in && lead.phone && !anonymised ? whatsappLink(lead.phone) : null;
  const rows: Array<[string, React.ReactNode]> = [
    ["Received", formatDate(lead.created_at)],
    ["Source", `${LEAD_SOURCE_LABELS[lead.source]}${lead.source_path ? ` (${lead.source_path})` : ""}`],
    ["Travel", travelWhen(lead) ?? "Dates not given"],
    ["Length", lead.days ? `${lead.days} days` : "Not given"],
    ["Travellers", `${lead.adults} adults${lead.children ? `, ${lead.children} children` : ""}`],
    ["Trip type", lead.traveller_type ? TRAVELLER_TYPE_LABELS[lead.traveller_type] : "Not given"],
    [
      "Budget",
      [lead.budget_level ? BUDGET_LABELS[lead.budget_level] : null, lead.budget_inr != null ? `₹${lead.budget_inr.toLocaleString("en-IN")}` : null]
        .filter(Boolean)
        .join(", ") || "Not given",
    ],
    ["Consent", `${lead.consent_version}, ${formatDate(lead.consent_at)}`],
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href={routes.adminLeads} className="text-sm text-lagoon-700 hover:underline">
          ← Leads
        </Link>
        <h1 className="mt-1 text-2xl font-bold">{anonymised ? "Anonymised lead" : lead.name}</h1>
        <p className="text-sm text-muted-foreground">{LEAD_STATUS_LABELS[lead.status]}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          {!anonymised ? (
            <section aria-labelledby="contact" className="rounded-xl border bg-white p-4">
              <h2 id="contact" className="font-semibold">
                Contact
              </h2>
              <ul className="mt-2 space-y-1 text-sm">
                <li>
                  <a href={`mailto:${lead.email}`} className="text-lagoon-700 underline">
                    {lead.email}
                  </a>
                </li>
                {lead.phone ? (
                  <li>
                    <a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} className="text-lagoon-700 underline">
                      {lead.phone}
                    </a>
                    {wa ? (
                      <>
                        {" · "}
                        <a href={wa} target="_blank" rel="noopener noreferrer" className="text-lagoon-700 underline">
                          WhatsApp
                        </a>
                      </>
                    ) : (
                      <span className="text-muted-foreground"> (no WhatsApp consent)</span>
                    )}
                  </li>
                ) : null}
              </ul>
            </section>
          ) : (
            <p className="rounded-xl border bg-white p-4 text-sm text-muted-foreground">
              Contact details were removed on {formatDate(lead.anonymised_at!)} under the data retention policy.
            </p>
          )}

          <section aria-labelledby="trip" className="rounded-xl border bg-white p-4">
            <h2 id="trip" className="font-semibold">
              Trip
            </h2>
            <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b py-1">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right">{v}</dd>
                </div>
              ))}
            </dl>
            {lead.message ? (
              <div className="mt-4">
                <h3 className="text-sm font-semibold">Message</h3>
                <p className="mt-1 text-sm whitespace-pre-line">{lead.message}</p>
              </div>
            ) : null}
            {catalog && inputs.success && plan.success ? (
              <div className="mt-4">
                <h3 className="text-sm font-semibold">{plan.data.title}</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                  {[...inputsLines(inputs.data, catalog), ...dayLines(plan.data, inputs.data, catalog)].map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : lead.trip_snapshot ? (
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer">Trip details (raw)</summary>
                <pre className="mt-2 max-h-80 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(lead.trip_snapshot, null, 2)}</pre>
              </details>
            ) : null}
          </section>

          <section aria-labelledby="history" className="rounded-xl border bg-white p-4">
            <h2 id="history" className="font-semibold">
              History
            </h2>
            <div className="mt-3">
              <LeadNoteForm id={lead.id} />
            </div>
            <ol className="mt-4 space-y-3">
              {(activity ?? []).map((a) => (
                <li key={a.id} className="border-t pt-3 text-sm">
                  <p className="text-xs text-muted-foreground">
                    {formatDate(a.created_at)} · {a.actor_id ? (actorName.get(a.actor_id) ?? "Staff") : "System"}
                  </p>
                  <p className="font-medium">
                    {ACTIVITY_LABELS[a.kind] ?? a.kind}
                    {a.kind === "status_change" && a.to_status
                      ? `: ${a.from_status ? `${LEAD_STATUS_LABELS[a.from_status]} → ` : ""}${LEAD_STATUS_LABELS[a.to_status]}`
                      : null}
                  </p>
                  {a.note ? <p className="whitespace-pre-line">{a.note}</p> : null}
                </li>
              ))}
              <li className="border-t pt-3 text-sm text-muted-foreground">{formatDate(lead.created_at)} · Lead received</li>
            </ol>
          </section>
        </div>

        <aside className="h-fit rounded-xl border bg-white p-4">
          <LeadStatusForm id={lead.id} status={lead.status} labels={LEAD_STATUS_LABELS} />
        </aside>
      </div>
    </div>
  );
}
