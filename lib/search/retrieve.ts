import "server-only";

import { getStaticSupabase } from "@/lib/supabase/static";
import type { Database } from "@/lib/supabase/database.types";
import { fuseCandidates } from "./rrf";
import type { SearchFilters, SearchHit } from "./types";

type CandidateRow = Database["public"]["Functions"]["search_candidates"]["Returns"][number];

export interface RetrieveInput {
  /** Normalised query text. */
  query: string;
  filters: SearchFilters;
  /** filters.place resolved to its destination id (unknown slugs are dropped before this). */
  placeId: string | null;
  /** Query embedding; null for keyword-only search. */
  embedding: number[] | null;
}

export type RetrieveResult = { ok: true; hits: SearchHit[]; semantic: boolean } | { ok: false; error: string };

function toHit(row: CandidateRow & { score: number }): SearchHit {
  // The generated RPC types mark every column non-null; most can be null.
  const r = row as { [K in keyof CandidateRow]: CandidateRow[K] | null } & { score: number };
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    url: row.url,
    title: row.title,
    summary: r.summary,
    kind: r.kind,
    category: r.category,
    placeIds: r.place_ids ?? [],
    imageUrl: r.image_path,
    ratingAvg: r.rating_avg,
    durationDays: r.duration_days,
    durationMinutes: r.duration_minutes,
    budgetMinInr: r.budget_min_inr,
    budgetMaxInr: r.budget_max_inr,
    score: row.score,
    matchedBy: [
      ...(r.keyword_rank != null ? (["keyword"] as const) : []),
      ...(r.fuzzy_rank != null ? (["fuzzy"] as const) : []),
      ...(r.vector_rank != null ? (["semantic"] as const) : []),
    ],
  };
}

async function candidates(input: RetrieveInput, withEmbedding: boolean) {
  const supabase = getStaticSupabase();
  if (!supabase) return { data: [] as CandidateRow[], error: null };
  const f = input.filters;
  return supabase.rpc("search_candidates", {
    p_query: input.query,
    p_embedding: withEmbedding && input.embedding ? JSON.stringify(input.embedding) : undefined,
    p_place_ids: input.placeId ? [input.placeId] : undefined,
    p_category: f.category,
    p_month: f.month,
    p_budget_max_inr: f.budgetMaxInr,
    p_days: f.durationDays,
    p_traveller: f.travellerType,
  });
}

/**
 * Hybrid retrieval: one database call returns up to ~140 candidates with
 * their rank in each list (full-text, fuzzy title, vector), already
 * filtered; RRF orders them here. If the vector part fails (say, an
 * embedding model with the wrong dimensions), it retries keyword-only.
 */
export async function retrieve(input: RetrieveInput): Promise<RetrieveResult> {
  let semantic = input.embedding !== null;
  let { data, error } = await candidates(input, semantic);
  if (error && semantic) {
    console.error(`search_candidates (with vector): ${error.message}; retrying keyword-only`);
    semantic = false;
    ({ data, error } = await candidates(input, false));
  }
  if (error) return { ok: false, error: error.message };

  const fused = fuseCandidates(
    (data ?? []).map((row) => ({
      ...row,
      keywordRank: (row.keyword_rank as number | null) ?? null,
      fuzzyRank: (row.fuzzy_rank as number | null) ?? null,
      vectorRank: (row.vector_rank as number | null) ?? null,
    })),
  );
  return { ok: true, hits: fused.map(toHit), semantic };
}
