import { loadEnvConfig } from "@next/env";
import type { Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../lib/supabase/database.types";

/*
 * Throwaway accounts for the signed-in E2E flows.
 *
 * Tests run against the Supabase project in .env.local. With the
 * service-role key they create an account through the Auth admin API, sign
 * the browser in through the app's own email-link route (/auth/confirm, the
 * same route a real sign-in email opens) and delete the account afterwards.
 * Deleting the user cascades to its profile, roles, trips and reviews.
 *
 * No email is sent: generateLink only returns the link. Every account is
 * tagged in user_metadata (e2e_run) so global-setup/teardown can sweep up
 * after a run that was killed half way.
 */

loadEnvConfig(process.cwd(), false, { info: () => {}, error: console.error });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

// Never against the live site: these tests create and delete accounts.
const liveSite = [process.env.SITE_ENV, process.env.VERCEL_ENV, process.env.CONTEXT].includes("production");

export const canCreateAccounts = Boolean(url && serviceKey) && !liveSite;
export const NO_ACCOUNTS = liveSite
  ? "Signed-in flows never run with SITE_ENV/VERCEL_ENV/CONTEXT=production: they create and delete accounts. Use a dev or staging project."
  : "Signed-in flows need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (README → End-to-end tests).";

export const E2E_EMAIL = /^e2e-[a-z0-9-]+@example\.com$/;

let client: SupabaseClient<Database> | null = null;

/** Service-role client for test setup only. Never used by the app under test. */
export function adminClient(): SupabaseClient<Database> {
  if (!url || !serviceKey) throw new Error(NO_ACCOUNTS);
  client ??= createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

export interface TestAccount {
  id: string;
  email: string;
  displayName: string;
}

const tag = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A confirmed account, optionally with a staff role (user_roles). */
export async function createAccount(label: string, role?: "moderator" | "admin"): Promise<TestAccount> {
  const id = tag();
  const email = `e2e-${label}-${id}@example.com`;
  const displayName = `E2E ${label} ${id}`;
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: displayName, e2e_run: process.env.E2E_RUN_ID ?? "manual" },
  });
  if (error || !data.user) throw new Error(`Couldn't create the test account: ${error?.message}`);
  const account = { id: data.user.id, email, displayName };
  if (role) {
    const { error: roleError } = await admin.from("user_roles").insert({ user_id: account.id, role });
    if (roleError) {
      await deleteAccount(account);
      throw new Error(`Couldn't give the test account the ${role} role: ${roleError.message}`);
    }
  }
  return account;
}

/**
 * Signs `page` in as `account` and lands on `next`, through the same
 * token-hash route the sign-in email links to.
 */
export async function signIn(page: Page, account: TestAccount, next: string): Promise<void> {
  const { data, error } = await adminClient().auth.admin.generateLink({ type: "magiclink", email: account.email });
  if (error || !data.properties?.hashed_token) throw new Error(`Couldn't make a sign-in link: ${error?.message}`);
  const params = new URLSearchParams({ token_hash: data.properties.hashed_token, type: "magiclink", next });
  await page.goto(`/auth/confirm?${params}`);
}

/** Deletes the account and, by cascade, everything it created. */
export async function deleteAccount(account: Pick<TestAccount, "id"> | null | undefined): Promise<void> {
  if (!account) return;
  const { error } = await adminClient().auth.admin.deleteUser(account.id);
  if (error && error.status !== 404) throw new Error(`Couldn't delete test account ${account.id}: ${error.message}`);
}

/**
 * Deletes leftover test accounts: those from this run (`runId`), or any
 * older than `olderThanMinutes` from runs that were killed before cleanup.
 */
export async function sweepTestAccounts({ runId, olderThanMinutes }: { runId?: string; olderThanMinutes?: number }): Promise<number> {
  const admin = adminClient();
  const cutoff = olderThanMinutes == null ? null : Date.now() - olderThanMinutes * 60_000;
  // Collect first, then delete: deleting while paging would shift the pages.
  const stale: string[] = [];
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Couldn't list accounts: ${error.message}`);
    for (const u of data.users) {
      if (!u.email || !E2E_EMAIL.test(u.email) || !u.user_metadata?.e2e_run) continue;
      const ours = runId != null && u.user_metadata.e2e_run === runId;
      const abandoned = cutoff != null && Date.parse(u.created_at) < cutoff;
      if (ours || abandoned) stale.push(u.id);
    }
    if (data.users.length < 200) break;
  }
  for (const id of stale) await deleteAccount({ id });
  return stale.length;
}
