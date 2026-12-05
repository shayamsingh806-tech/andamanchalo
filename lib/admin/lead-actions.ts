"use server";

import { z } from "zod";
import { Constants } from "@/lib/supabase/database.types";
import { dbError, fail, invalid, staff, type AdminResult } from "./action-kit";

/*
 * Lead inbox actions, admins only. A status change is logged to the lead's
 * activity by a database trigger; notes and contact records are added here.
 */

const statusSchema = z
  .object({ id: z.uuid(), status: z.enum(Constants.public.Enums.lead_status), note: z.string().trim().max(4000).optional() })
  .strict();

export async function setLeadStatus(input: unknown): Promise<AdminResult> {
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff(["admin"]);
  if (!ctx) return fail("Only admins can work on leads.");
  const { id, status, note } = parsed.data;
  const { data, error } = await ctx.supabase.from("leads").update({ status }).eq("id", id).select("id");
  if (error) return dbError(error);
  if (!data.length) return fail("This lead no longer exists.");
  if (note) {
    const res = await ctx.supabase.from("lead_activities").insert({ lead_id: id, actor_id: ctx.userId, kind: "note", note });
    if (res.error) return dbError(res.error);
  }
  return { ok: true };
}

const noteSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(["note", "email", "whatsapp", "call"]),
    note: z.string().trim().min(1, "Write a note.").max(4000, "Keep notes under 4,000 characters."),
  })
  .strict();

export async function addLeadNote(input: unknown): Promise<AdminResult> {
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff(["admin"]);
  if (!ctx) return fail("Only admins can work on leads.");
  const { id, kind, note } = parsed.data;
  const { error } = await ctx.supabase.from("lead_activities").insert({ lead_id: id, actor_id: ctx.userId, kind, note });
  if (error) return dbError(error);
  return { ok: true };
}
