import "server-only";

import type { AiProvider } from "@/lib/ai/types";
import type { EmbeddingsProvider } from "@/lib/embeddings/types";
import { serverEnv } from "@/lib/env.server";
import { mockParse, parseSchema, parseSystemPrompt, parseUserMessage, toFilters, type PlaceOption } from "./prompts";
import type { Requester } from "./requester";
import type { AiSearchStatus, SearchFilters } from "./types";

/**
 * The two AI steps before retrieval, run in parallel and each capped at
 * AI_TIMEOUT_MS (4 s by default). Neither ever throws: on failure search
 * carries on keyword-only, without filters from the query.
 */

export async function parseQuery(
  ai: AiProvider,
  normalized: string,
  places: readonly PlaceOption[],
  who: Requester,
): Promise<{ status: AiSearchStatus; filters: SearchFilters }> {
  const result = await ai.structured({
    system: parseSystemPrompt(places),
    prompt: parseUserMessage(normalized),
    schema: parseSchema(places.map((p) => p.slug)),
    maxTokens: 2048,
    timeoutMs: serverEnv.AI_TIMEOUT_MS,
    fast: true,
    meta: { feature: "search_parse", userId: who.userId, ipHash: who.ipHash },
    mock: () => mockParse(normalized, places),
  });
  if (result.status === "ok") return { status: "ok", filters: toFilters(result.data) };
  return { status: result.status === "timeout" ? "timeout" : "error", filters: {} };
}

export async function embedQuery(embeddings: EmbeddingsProvider, normalized: string): Promise<number[] | null> {
  try {
    const [vector] = await embeddings.embed([normalized], "query", {
      signal: AbortSignal.timeout(serverEnv.AI_TIMEOUT_MS),
    });
    return vector ?? null;
  } catch (e) {
    console.error(`query embedding failed: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}
