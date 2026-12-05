import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { getStaticSupabase } from "@/lib/supabase/static";
import type { RedirectRule } from "./redirect-rules";
import { CONTENT_INDEX_TAG, REDIRECTS_TAG } from "./tags";

/**
 * The whole redirects table, cached. Unknown URLs are matched against it in
 * memory (resolveRedirect), so a stray or malicious path never costs a
 * database call. Refreshed when an editor changes a redirect, and with the
 * content index (slug changes add redirects through a database trigger).
 */
export async function getRedirectRules(): Promise<RedirectRule[]> {
  "use cache";
  cacheTag(REDIRECTS_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase.from("redirects").select("from_path, to_path, status_code, match_prefix").limit(10_000);
  if (error) throw new Error(`Loading redirects failed: ${error.message}`);
  return data.map((r) => ({ from: r.from_path, to: r.to_path, status: r.status_code as RedirectRule["status"], prefix: r.match_prefix }));
}
