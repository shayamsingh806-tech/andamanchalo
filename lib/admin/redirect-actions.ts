"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { resolveRedirect, type RedirectRule } from "@/lib/data/redirect-rules";
import { REDIRECTS_TAG } from "@/lib/data/tags";
import { dbError, fail, invalid, staff, type AdminResult } from "./action-kit";
import { getAdminIndex } from "./content";

/*
 * The redirect manager (spec §11). Slug changes add redirects on their own
 * (a database trigger); editors add the rest here, e.g. old URLs from a
 * previous site. Loops and redirects away from admin or system addresses
 * are refused.
 */

const RESERVED = /^\/(admin|api|auth|_next)(\/|$)/;

const pathSchema = z
  .string()
  .trim()
  .max(500, "Keep addresses under 500 characters.")
  .regex(/^\/[^\s?#]*$/, "Use a path on this site that starts with /, without ? or #, like /old-page.")
  // The site never has trailing slashes.
  .transform((p) => (p.length > 1 ? p.replace(/\/+$/, "") : p));

const redirectSchema = z
  .object({
    id: z.uuid().nullish(),
    from_path: pathSchema,
    to_path: pathSchema,
    status_code: z.union([z.literal(301), z.literal(302), z.literal(308)]),
    match_prefix: z.boolean().default(false),
  })
  .strict()
  .refine((v) => v.from_path !== "/", { message: "The home page can't be redirected.", path: ["from_path"] })
  .refine((v) => !RESERVED.test(v.from_path), { message: "Admin, sign-in and system addresses can't be redirected.", path: ["from_path"] })
  .refine((v) => v.from_path !== v.to_path, { message: "An address can't redirect to itself.", path: ["to_path"] });

export async function saveRedirect(input: unknown): Promise<AdminResult> {
  const parsed = redirectSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff(["editor"]);
  if (!ctx) return fail("Only editors can manage redirects.");
  const { id, ...values } = parsed.data;

  // Would the table loop once this rule is in it?
  const { data: rows, error: readError } = await ctx.supabase.from("redirects").select("id, from_path, to_path, status_code, match_prefix").limit(10_000);
  if (readError) return dbError(readError);
  const rules: RedirectRule[] = rows
    .filter((r) => r.id !== id)
    .map((r) => ({ from: r.from_path, to: r.to_path, status: r.status_code as RedirectRule["status"], prefix: r.match_prefix }));
  rules.push({ from: values.from_path, to: values.to_path, status: values.status_code, prefix: values.match_prefix });
  if (!resolveRedirect(values.from_path, rules)) {
    return fail("This would send visitors round in a loop. Check where the new address redirects to.", { to_path: "Creates a loop." });
  }

  const { error } = id
    ? await ctx.supabase.from("redirects").update({ ...values, auto_created: false }).eq("id", id)
    : await ctx.supabase.from("redirects").insert({ ...values, created_by: ctx.userId });
  if (error) {
    if (error.code === "23505") return fail("There is already a redirect from that address. Edit that one instead.", { from_path: "Already redirected." });
    return dbError(error);
  }
  updateTag(REDIRECTS_TAG);

  const index = await getAdminIndex();
  const live = [...index.destinations, ...index.pois, ...index.guides, ...index.itineraries].some((e) => e.url === values.from_path);
  return {
    ok: true,
    warning: live ? `Saved, but ${values.from_path} is a page on the site: the redirect only applies once that page is unpublished or moved.` : undefined,
  };
}

export async function deleteRedirect(id: unknown): Promise<AdminResult> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return fail("Invalid request.");
  const ctx = await staff(["editor"]);
  if (!ctx) return fail("Only editors can manage redirects.");
  const { error } = await ctx.supabase.from("redirects").delete().eq("id", parsed.data);
  if (error) return dbError(error);
  updateTag(REDIRECTS_TAG);
  return { ok: true };
}
