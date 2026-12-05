import "server-only";

import type { z } from "zod";
import { getSessionUser, getUserRoles, type AppRole } from "@/lib/auth/session";
import { getServerSupabase } from "@/lib/supabase/server";
import type { Supa } from "./content";
import { firstIssue, issuesByPath } from "./schemas";

/*
 * Shared pieces of the admin server actions: the result shape the forms
 * expect, role checks, and database errors as messages people can act on.
 */

export type AdminResult<T = object> = ({ ok: true; warning?: string } & T) | { ok: false; message: string; fields?: Record<string, string> };
export type Fail = { ok: false; message: string; fields?: Record<string, string> };

export const fail = (message: string, fields?: Record<string, string>): Fail => ({ ok: false, message, fields });
export const invalid = (error: z.ZodError): Fail => fail(firstIssue(error), issuesByPath(error));

/** Database errors as messages an editor can act on. */
export function dbError(error: { code?: string; message: string; details?: string | null }): Fail {
  switch (error.code) {
    case "23505":
      return fail("That slug (or name) is already used by another page of this kind. Choose a different one.");
    case "23514":
    case "22P02":
    case "22003":
      return fail(`A value is out of range or in the wrong format (${error.message.replace(/^.*constraint "?([^"]+)"?.*$/, "$1")}).`);
    case "23503":
      return fail("Something this refers to no longer exists. Reload the page and try again.");
    case "42501":
      return fail("You don't have permission to do that.");
    case "PT403":
    case "PT404":
    case "PT422":
      return fail(error.message);
    default:
      console.error("admin write failed", error.code, error.message);
      return fail("That didn't save. Please try again.");
  }
}

export interface Ctx {
  userId: string;
  roles: AppRole[];
  supabase: Supa;
}

export async function staff(allowed: readonly AppRole[]): Promise<Ctx | null> {
  const [user, supabase, roles] = await Promise.all([getSessionUser(), getServerSupabase(), getUserRoles()]);
  if (!user || !supabase) return null;
  if (!roles.some((r) => r === "admin" || allowed.includes(r))) return null;
  return { userId: user.id, roles, supabase };
}

