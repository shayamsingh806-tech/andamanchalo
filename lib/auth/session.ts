import "server-only";

import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { routes } from "@/lib/routes";
import type { Enums } from "@/lib/supabase/database.types";
import { getServerSupabase } from "@/lib/supabase/server";

/*
 * Data Access Layer for the signed-in user. Every protected page, layout and
 * server action goes through these helpers; RLS enforces the same rules again
 * in the database. They read cookies, so callers must sit inside <Suspense>.
 */

export type AppRole = Enums<"app_role">;
export type SessionUser = { id: string; email: string | null };

export const STAFF_ROLES: readonly AppRole[] = ["admin", "editor", "moderator"];

/** The verified user for this request, or null. Deduplicated per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await getServerSupabase();
  if (!supabase) return null;
  // getClaims() verifies the JWT signature (unlike getSession()), so it's safe for authorisation.
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims || typeof claims.sub !== "string") return null;
  const sub = claims.sub;
  const email = claims.email;
  return { id: sub, email: typeof email === "string" ? email : null };
});

/** Roles of the current user (RLS only returns the caller's own rows). */
export const getUserRoles = cache(async (): Promise<AppRole[]> => {
  const user = await getSessionUser();
  const supabase = await getServerSupabase();
  if (!user || !supabase) return [];
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  if (error) throw new Error(`Could not load roles: ${error.message}`);
  return data.map((r) => r.role);
});

/** Redirects to the login page (then back to `returnTo`) when signed out. */
export async function requireUser(returnTo: string = routes.account): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`${routes.login}?next=${encodeURIComponent(returnTo)}`);
  return user;
}

/**
 * Requires one of `allowed` (admins always pass). Non-staff get a 404 rather
 * than a 403 so the admin area doesn't advertise itself.
 */
export async function requireRole(allowed: readonly AppRole[], returnTo: string = routes.admin) {
  const user = await requireUser(returnTo);
  const roles = await getUserRoles();
  if (!roles.some((r) => r === "admin" || allowed.includes(r))) notFound();
  return { user, roles };
}
