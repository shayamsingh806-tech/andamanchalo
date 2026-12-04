import "server-only";

import { runAfter } from "@/lib/after";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { scrubPii } from "./normalize";
import type { AiSearchStatus, SearchFilters } from "./types";

/**
 * Anonymised search log (spec §7): the PII-scrubbed normalised query, the
 * filters used, how many results, how the AI step went, and a daily-salted
 * session hash. No user id, IP or user agent. Zero-result searches feed the
 * admin "content gaps" list. Written after the response; skipped without the
 * service role key.
 */
export function logSearch(entry: {
  normalized: string;
  filters: SearchFilters;
  resultCount: number;
  aiStatus: AiSearchStatus;
  latencyMs: number;
  sessionHash: string;
}): void {
  const admin = getAdminSupabase();
  if (!admin || !entry.normalized) return;
  runAfter(async () => {
    const { error } = await admin.from("search_logs").insert({
      normalized_query: scrubPii(entry.normalized).slice(0, 300),
      parsed_filters: Object.keys(entry.filters).length > 0 ? (entry.filters as Json) : null,
      result_count: entry.resultCount,
      ai_status: entry.aiStatus,
      latency_ms: Math.round(entry.latencyMs),
      session_hash: entry.sessionHash,
    });
    if (error) throw new Error(`search_logs insert: ${error.message}`);
  });
}
