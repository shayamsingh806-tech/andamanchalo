import "server-only";

import { runAfter } from "@/lib/after";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { AiCallMeta } from "./types";

export interface AiRequestLog {
  provider: string;
  model: string;
  status: string;
  latencyMs: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  cacheReadTokens?: number | null;
  errorCode?: string | null;
  stopReason?: string | null;
}

/**
 * One row in ai_requests per model call (cost and reliability dashboard).
 * Written after the response; skipped without the service role key.
 */
export function logAiRequest(meta: AiCallMeta, entry: AiRequestLog): void {
  const admin = getAdminSupabase();
  if (!admin) return;
  runAfter(async () => {
    const { error } = await admin.from("ai_requests").insert({
      feature: meta.feature,
      provider: entry.provider,
      model: entry.model,
      status: entry.status,
      latency_ms: Math.round(entry.latencyMs),
      input_tokens: entry.inputTokens ?? null,
      output_tokens: entry.outputTokens ?? null,
      cache_read_tokens: entry.cacheReadTokens ?? null,
      error_code: entry.errorCode?.slice(0, 100) ?? null,
      stop_reason: entry.stopReason ?? null,
      user_id: meta.userId ?? null,
      ip_hash: meta.ipHash ?? null,
    });
    if (error) throw new Error(`ai_requests insert: ${error.message}`);
  });
}
