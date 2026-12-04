import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { scrubPii } from "./normalize";
import { PROMPT_VERSION } from "./prompts";
import { FILTER_KEYS, POI_CATEGORIES, TRAVELLER_TYPES, type SearchEntity, type SearchFilters } from "./types";

/*
 * 7-day cache of AI work per normalised query (search_cache, service role
 * only), so a popular question costs one model call a week, not one per
 * visitor. Two independent rows per query: the filters the model read, and
 * the answer card. Re-indexing a page deletes cached answers that cited it
 * (lib/search/indexer.ts). Without the service role key nothing is cached.
 */

export const CACHE_DAYS = 7;

type Part = "filters" | "answer";

export const cacheKey = (part: Part, normalized: string): string =>
  createHash("sha256").update(`${part}\n${PROMPT_VERSION}\n${normalized}`).digest("hex");

const filtersSchema = z
  .object({
    place: z.string().regex(/^[a-z0-9-]{1,100}$/).optional(),
    category: z.enum(POI_CATEGORIES).optional(),
    month: z.number().int().min(1).max(12).optional(),
    budgetMaxInr: z.number().int().min(1000).max(10_000_000).optional(),
    durationDays: z.number().int().min(1).max(21).optional(),
    travellerType: z.enum(TRAVELLER_TYPES).optional(),
  })
  .strip();

const answerSchema = z.object({
  status: z.enum(["ok", "no_answer"]),
  text: z.string().max(4000),
  sources: z
    .array(z.object({ n: z.number().int().min(1), title: z.string(), url: z.string().startsWith("/") }))
    .max(10),
});

export type CachedAnswer = z.infer<typeof answerSchema>;

async function read(part: Part, normalized: string): Promise<{ parsed_filters: Json; answer: Json } | null> {
  const admin = getAdminSupabase();
  if (!admin || !normalized) return null;
  const { data, error } = await admin
    .from("search_cache")
    .select("parsed_filters, answer")
    .eq("query_hash", cacheKey(part, normalized))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) console.error(`search_cache read: ${error.message}`);
  return data ?? null;
}

async function write(
  part: Part,
  normalized: string,
  row: { parsed_filters?: Json; answer?: Json; result_refs?: Json; model?: string | null },
): Promise<void> {
  const admin = getAdminSupabase();
  if (!admin) return;
  const { error } = await admin.from("search_cache").upsert({
    query_hash: cacheKey(part, normalized),
    normalized_query: scrubPii(normalized),
    parsed_filters: row.parsed_filters ?? null,
    answer: row.answer ?? null,
    result_refs: row.result_refs ?? [],
    model: row.model ?? null,
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + CACHE_DAYS * 86_400_000).toISOString(),
  });
  if (error) throw new Error(`search_cache write: ${error.message}`);
}

/** Filters the model read from this query earlier, if still cached. */
export async function readCachedFilters(normalized: string): Promise<SearchFilters | null> {
  const row = await read("filters", normalized);
  const parsed = filtersSchema.safeParse(row?.parsed_filters);
  return parsed.success ? parsed.data : null;
}

export async function writeCachedFilters(normalized: string, filters: SearchFilters): Promise<void> {
  const only = Object.fromEntries(FILTER_KEYS.filter((k) => filters[k] !== undefined).map((k) => [k, filters[k]]));
  await write("filters", normalized, { parsed_filters: only as Json });
}

export async function readCachedAnswer(normalized: string): Promise<CachedAnswer | null> {
  const row = await read("answer", normalized);
  const parsed = answerSchema.safeParse(row?.answer);
  return parsed.success ? parsed.data : null;
}

/** Store an answer with the pages it was built from (so editing one of them clears it). */
export async function writeCachedAnswer(
  normalized: string,
  answer: CachedAnswer,
  refs: Array<{ type: SearchEntity; id: string; url: string }>,
  model: string,
): Promise<void> {
  await write("answer", normalized, { answer: answer as unknown as Json, result_refs: refs as unknown as Json, model });
}

/** Housekeeping, run by the jobs worker. */
export async function purgeExpiredCache(): Promise<void> {
  const admin = getAdminSupabase();
  if (!admin) return;
  const { error } = await admin.from("search_cache").delete().lt("expires_at", new Date().toISOString());
  if (error) console.error(`search_cache purge: ${error.message}`);
}
