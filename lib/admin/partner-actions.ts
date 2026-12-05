"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { PARTNERS_TAG } from "@/lib/data/tags";
import { dbError, fail, invalid, staff, type AdminResult } from "./action-kit";

/*
 * Licences, registrations, associations, partners and awards shown on
 * /about (spec §10, "admin-managed"). Admin only, like the partners RLS
 * policy. Saving refreshes the cached list on the about page.
 */

const PARTNER_KINDS = ["licence", "association", "partner", "award"] as const;

const partnerSchema = z
  .object({
    id: z.uuid().nullish(),
    kind: z.enum(PARTNER_KINDS),
    name: z.string().trim().min(2, "Give a name of at least 2 characters.").max(120, "Keep the name under 120 characters."),
    registration_no: z
      .string()
      .trim()
      .max(80, "Keep the number under 80 characters.")
      .transform((v) => v || null),
    url: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "Use a full https:// address, or leave it empty.")
      .transform((v) => v || null),
    logo_media_id: z.uuid().nullable(),
    position: z.coerce.number().int().min(0, "Use 0 or more.").max(999, "Use a number under 1000."),
    is_active: z.boolean(),
  })
  .strict();

export async function savePartner(input: unknown): Promise<AdminResult<{ id: string }>> {
  const parsed = partnerSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff([]);
  if (!ctx) return fail("Only admins can manage licences and partners.");
  const { id, ...values } = parsed.data;
  const { data, error } = id
    ? await ctx.supabase.from("partners").update(values).eq("id", id).select("id").single()
    : await ctx.supabase.from("partners").insert(values).select("id").single();
  if (error) return dbError(error);
  updateTag(PARTNERS_TAG);
  return { ok: true, id: data.id };
}

export async function deletePartner(id: unknown): Promise<AdminResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return fail("Invalid request.");
  const ctx = await staff([]);
  if (!ctx) return fail("Only admins can manage licences and partners.");
  const { error } = await ctx.supabase.from("partners").delete().eq("id", parsed.data);
  if (error) return dbError(error);
  updateTag(PARTNERS_TAG);
  return { ok: true };
}
