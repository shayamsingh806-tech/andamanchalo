"use server";

import { z } from "zod";
import { dbError, fail, invalid, staff, type AdminResult } from "./action-kit";
import { STAFF_ROLES, type TeamMember } from "./team";

/*
 * The team screen's actions, admins only. The database functions check the
 * role again and refuse to let an admin remove their own admin role.
 */

const findSchema = z.object({ email: z.email("Enter the full sign-in email.").max(320) }).strict();

/** One account by its exact sign-in email (null when there is none). */
export async function findAccount(input: unknown): Promise<AdminResult<{ account: TeamMember | null }>> {
  const parsed = findSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff([]);
  if (!ctx) return fail("Only admins can manage the team.");
  const { data, error } = await ctx.supabase.rpc("admin_find_user", { p_email: parsed.data.email });
  if (error) return dbError(error);
  const row = data[0];
  return {
    ok: true,
    account: row ? { userId: row.user_id, email: row.email, displayName: row.display_name, roles: row.roles } : null,
  };
}

const roleSchema = z.object({ userId: z.uuid(), role: z.enum(STAFF_ROLES), grant: z.boolean() }).strict();

export async function setStaffRole(input: unknown): Promise<AdminResult> {
  const parsed = roleSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff([]);
  if (!ctx) return fail("Only admins can manage the team.");
  const { userId, role, grant } = parsed.data;
  const { error } = await ctx.supabase.rpc("admin_set_role", { p_user_id: userId, p_role: role, p_grant: grant });
  if (error) return dbError(error);
  return { ok: true };
}
