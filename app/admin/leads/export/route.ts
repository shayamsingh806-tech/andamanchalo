import { toCsv } from "@/lib/admin/csv";
import { LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, leadFilters, leadQuery, snapshotTitle } from "@/lib/admin/leads";
import { getUserRoles } from "@/lib/auth/session";
import { getServerSupabase } from "@/lib/supabase/server";

/*
 * GET /admin/leads/export?status=&q=: the leads list as CSV, admins only.
 * Personal data: never cached, and anonymised leads export without
 * contact details (the database already blanked them).
 */

const HEADERS = [
  "Received",
  "Status",
  "Name",
  "Email",
  "Phone",
  "WhatsApp OK",
  "Travel start",
  "Travel month",
  "Days",
  "Adults",
  "Children",
  "Trip type",
  "Budget level",
  "Budget (INR)",
  "Trip",
  "Message",
  "Source",
  "Source page",
  "UTM",
  "Anonymised",
] as const;

export async function GET(request: Request) {
  const roles = await getUserRoles();
  const supabase = await getServerSupabase();
  if (!supabase || !roles.includes("admin")) return new Response("Not found", { status: 404 });

  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const { data, error } = await leadQuery(supabase, leadFilters(sp), 5000);
  if (error) {
    console.error("lead export failed", error.code, error.message);
    return new Response("Export failed", { status: 500 });
  }

  const csv = toCsv(
    HEADERS,
    data.map((l) => [
      l.created_at,
      LEAD_STATUS_LABELS[l.status],
      l.name,
      l.email,
      l.phone,
      l.whatsapp_opt_in ? "yes" : "no",
      l.travel_start,
      l.travel_month?.slice(0, 7),
      l.days,
      l.adults,
      l.children,
      l.traveller_type,
      l.budget_level,
      l.budget_inr,
      snapshotTitle(l.trip_snapshot),
      l.message,
      LEAD_SOURCE_LABELS[l.source],
      l.source_path,
      l.utm,
      l.anonymised_at ? "yes" : "",
    ]),
  );
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${date}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
