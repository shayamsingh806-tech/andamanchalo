import "server-only";

import type { Enums } from "@/lib/supabase/database.types";
import type { Supa } from "./content";

/*
 * The leads inbox (spec §11): quote requests and enquiries, admins only
 * (row-level security enforces it). Filters are shared by the list and the
 * CSV export so the export is exactly what the list shows.
 */

export type LeadStatus = Enums<"lead_status">;
export const LEAD_STATUSES: readonly LeadStatus[] = ["new", "contacted", "quoted", "won", "lost"];
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  quoted: "Quoted",
  won: "Won",
  lost: "Lost",
};
export const LEAD_SOURCE_LABELS: Record<Enums<"lead_source">, string> = {
  itinerary_quote: "Itinerary quote",
  contact_form: "Contact form",
  place_enquiry: "Page enquiry",
  whatsapp_click: "WhatsApp click",
};

export interface LeadFilters {
  status: LeadStatus | null;
  q: string;
}

export function leadFilters(sp: Record<string, string | string[] | undefined>): LeadFilters {
  const status = typeof sp.status === "string" && LEAD_STATUSES.includes(sp.status as LeadStatus) ? (sp.status as LeadStatus) : null;
  // Characters that would break a PostgREST or() filter are dropped.
  const q = typeof sp.q === "string" ? sp.q.replace(/[,()"\\%_]/g, " ").trim().slice(0, 100) : "";
  return { status, q };
}

export const LEAD_LIST_COLS =
  "id, created_at, name, email, phone, whatsapp_opt_in, travel_start, travel_month, days, adults, children, traveller_type, budget_level, budget_inr, source, source_path, status, message, anonymised_at, trip_snapshot, utm";

export function leadQuery(supabase: Supa, f: LeadFilters, limit: number) {
  let query = supabase.from("leads").select(LEAD_LIST_COLS).order("created_at", { ascending: false }).limit(limit);
  if (f.status) query = query.eq("status", f.status);
  if (f.q) query = query.or(`name.ilike.%${f.q}%,email.ilike.%${f.q}%,phone.ilike.%${f.q}%`);
  return query;
}

/** "Mar 2027", "from 4 Jan 2027" or null. */
export function travelWhen(l: { travel_start: string | null; travel_month: string | null }): string | null {
  if (l.travel_start) return `from ${new Date(`${l.travel_start}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`;
  if (l.travel_month) return new Date(`${l.travel_month}T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
  return null;
}

/** The trip title from a quote's frozen plan, when there is one. */
export function snapshotTitle(snapshot: unknown): string | null {
  const title = (snapshot as { plan?: { title?: unknown } } | null)?.plan?.title;
  return typeof title === "string" ? title : null;
}
