import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import type { Database } from "./database.types";

/**
 * Service-role client. BYPASSES ROW LEVEL SECURITY.
 *
 * Only for trusted server code that has already authorised the caller:
 * job workers, moderation pipelines, lead intake after Turnstile + rate
 * limiting, account deletion. Never pass its results to the client without
 * filtering, and never import this file from a Client Component (the
 * `server-only` import makes that a build error).
 */
export function getAdminSupabase(): SupabaseClient<Database> | null {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  const key = serverEnv.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
