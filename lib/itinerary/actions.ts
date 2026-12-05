"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import { localRateLimit } from "@/lib/rate-limit";
import { getServerSupabase } from "@/lib/supabase/server";
import { getPlannerCatalog } from "./catalog.server";
import { scheduleTrip, snapshotPlan } from "./engine";
import { GENERATED_BY, tripInputsSchema, tripPlanSchema, uuidString, type TripInputs, type TripPlan } from "./schema";

/*
 * Saved trips (My Trips). Every call goes through the signed-in user's own
 * Supabase client, so row-level security limits it to their trips; the
 * database also caps new trips per day and the size of a plan.
 */

export type TripActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: "login" | "invalid" | "not_found" | "limit" | "unavailable"; message: string };

export interface SavedTrip {
  id: string;
  title: string;
  inputs: TripInputs;
  plan: TripPlan;
  generatedBy: (typeof GENERATED_BY)[number] | null;
  isShared: boolean;
  shareId: string | null;
  updatedAt: string;
}

const fail = (error: Extract<TripActionResult, { ok: false }>["error"], message: string): Extract<TripActionResult, { ok: false }> => ({
  ok: false,
  error,
  message,
});

const LOGIN = fail("login", "Log in to save your trip.");
const UNAVAILABLE = fail("unavailable", "Saving trips isn't available right now. Please try again later.");

const saveSchema = z
  .object({
    id: uuidString.optional(),
    inputs: tripInputsSchema,
    plan: tripPlanSchema,
    generatedBy: z.enum(GENERATED_BY).nullable(),
    templateId: uuidString.nullable().optional(),
  })
  .strict();

const titleSchema = z.string().trim().min(1).max(120);

type Failure = Extract<TripActionResult, { ok: false }>;
type UserClient =
  | { error: Failure }
  | { error: null; user: SessionUser; supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>> };

/** The signed-in user's client, or the reason there isn't one. */
async function userClient(): Promise<UserClient> {
  const [user, supabase] = await Promise.all([getSessionUser(), getServerSupabase()]);
  if (!supabase) return { error: UNAVAILABLE };
  if (!user) return { error: LOGIN };
  // A flood guard per instance on top of the database's daily cap.
  if (!localRateLimit(`trips:${user.id}`, 60, 60).allowed) {
    return { error: fail("limit", "You're saving very quickly. Please wait a moment and try again.") };
  }
  return { error: null, user, supabase };
}

/** Postgres errors raised by the trips triggers, in visitor terms. */
function dbError(error: { code?: string; message: string }) {
  if (error.code === "PT429") return fail("limit", "You've saved a lot of trips today. Please try again tomorrow.");
  if (error.code === "PT403") return fail("unavailable", "This account can't save trips.");
  if (error.code === "23514") return fail("invalid", "This trip is too large to save. Try removing some days or stops.");
  console.error("trips write failed", error.code, error.message);
  return fail("unavailable", "We couldn't save your trip. Please try again.");
}

const toSaved = (row: {
  id: string;
  title: string;
  inputs: unknown;
  plan: unknown;
  generated_by: string | null;
  is_shared: boolean;
  share_id: string | null;
  updated_at: string;
}): SavedTrip | null => {
  const inputs = tripInputsSchema.safeParse(row.inputs);
  const plan = tripPlanSchema.safeParse(row.plan);
  if (!inputs.success || !plan.success) return null;
  return {
    id: row.id,
    title: row.title,
    inputs: inputs.data,
    plan: plan.data,
    generatedBy: (GENERATED_BY as readonly string[]).includes(row.generated_by ?? "")
      ? (row.generated_by as SavedTrip["generatedBy"])
      : null,
    isShared: row.is_shared,
    shareId: row.share_id,
    updatedAt: row.updated_at,
  };
};

const COLUMNS = "id, title, inputs, plan, generated_by, is_shared, share_id, updated_at";

/**
 * Create or update a trip. The engine's times and durations are written
 * into the plan as a snapshot, so shared links and quotes show the plan as
 * it was saved.
 */
export async function saveTrip(input: unknown): Promise<TripActionResult<{ trip: SavedTrip }>> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", "Some trip details aren't valid. Please check and try again.");
  const client = await userClient();
  if (client.error) return client.error;
  const { supabase } = client;

  const { id, inputs, generatedBy, templateId } = parsed.data;
  const catalog = await getPlannerCatalog();
  const plan = snapshotPlan(parsed.data.plan, scheduleTrip(parsed.data.plan, inputs, catalog));
  const values = {
    title: plan.title,
    inputs,
    plan,
    plan_version: plan.v,
    generated_by: generatedBy,
    source_template_id: templateId ?? null,
  };

  const query = id
    ? supabase.from("trips").update(values).eq("id", id).select(COLUMNS).maybeSingle()
    : supabase.from("trips").insert(values).select(COLUMNS).single();
  const { data, error } = await query;
  if (error) return dbError(error);
  if (!data) return fail("not_found", "We couldn't find that trip. It may have been deleted.");
  const trip = toSaved(data);
  return trip ? { ok: true, trip } : fail("invalid", "This trip couldn't be read back.");
}

/** One of the signed-in user's trips, for opening it in the builder. */
export async function getMyTrip(id: unknown): Promise<TripActionResult<{ trip: SavedTrip }>> {
  const tripId = uuidString.safeParse(id);
  if (!tripId.success) return fail("not_found", "We couldn't find that trip.");
  const client = await userClient();
  if (client.error) return client.error;
  const { data, error } = await client.supabase.from("trips").select(COLUMNS).eq("id", tripId.data).maybeSingle();
  if (error) return dbError(error);
  const trip = data ? toSaved(data) : null;
  return trip ? { ok: true, trip } : fail("not_found", "We couldn't find that trip. It may have been deleted.");
}

export async function renameTrip(id: unknown, title: unknown): Promise<TripActionResult> {
  const tripId = uuidString.safeParse(id);
  const name = titleSchema.safeParse(title);
  if (!tripId.success || !name.success) return fail("invalid", "Trip names need 1 to 120 characters.");
  const client = await userClient();
  if (client.error) return client.error;

  // The title lives in two places: the column (lists) and the plan (exports).
  const { data: row, error: readError } = await client.supabase.from("trips").select("plan").eq("id", tripId.data).maybeSingle();
  if (readError) return dbError(readError);
  const plan = tripPlanSchema.safeParse(row?.plan);
  if (!row || !plan.success) return fail("not_found", "We couldn't find that trip.");
  const { error } = await client.supabase
    .from("trips")
    .update({ title: name.data, plan: { ...plan.data, title: name.data } })
    .eq("id", tripId.data);
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function duplicateTrip(id: unknown): Promise<TripActionResult<{ id: string }>> {
  const tripId = uuidString.safeParse(id);
  if (!tripId.success) return fail("not_found", "We couldn't find that trip.");
  const client = await userClient();
  if (client.error) return client.error;
  const { data: row, error: readError } = await client.supabase
    .from("trips")
    .select("title, inputs, plan, plan_version, generated_by, source_template_id")
    .eq("id", tripId.data)
    .maybeSingle();
  if (readError) return dbError(readError);
  const plan = tripPlanSchema.safeParse(row?.plan);
  if (!row || !plan.success) return fail("not_found", "We couldn't find that trip.");
  const title = `Copy of ${row.title}`.slice(0, 120);
  const { data, error } = await client.supabase
    .from("trips")
    .insert({ ...row, title, plan: { ...plan.data, title } })
    .select("id")
    .single();
  if (error) return dbError(error);
  refresh();
  return { ok: true, id: data.id };
}

export async function deleteTrip(id: unknown): Promise<TripActionResult> {
  const tripId = uuidString.safeParse(id);
  if (!tripId.success) return fail("not_found", "We couldn't find that trip.");
  const client = await userClient();
  if (client.error) return client.error;
  const { error } = await client.supabase.from("trips").delete().eq("id", tripId.data);
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

/**
 * Turn the share link on or off. Turning it off clears the token (database
 * trigger), so a link that was sent around stops working.
 */
export async function setTripShared(id: unknown, shared: unknown): Promise<TripActionResult<{ shareId: string | null }>> {
  const tripId = uuidString.safeParse(id);
  if (!tripId.success || typeof shared !== "boolean") return fail("invalid", "We couldn't update sharing.");
  const client = await userClient();
  if (client.error) return client.error;
  const { data, error } = await client.supabase
    .from("trips")
    .update({ is_shared: shared })
    .eq("id", tripId.data)
    .select("share_id")
    .maybeSingle();
  if (error) return dbError(error);
  if (!data) return fail("not_found", "We couldn't find that trip.");
  return { ok: true, shareId: data.share_id };
}
