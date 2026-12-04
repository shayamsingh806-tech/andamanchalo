import "server-only";

import { z } from "zod";

/** The response shape Voyage and OpenAI share: data[].embedding / data[].index. */
const responseSchema = z.object({
  data: z.array(z.object({ embedding: z.array(z.number()), index: z.number().int() })),
  usage: z.object({ total_tokens: z.number().optional() }).optional(),
});

export interface EmbeddingResponse {
  vectors: number[][];
  tokens: number | null;
}

/**
 * POST an embeddings request and return vectors in input order, checking the
 * count and dimensions so a misconfigured model can't write bad vectors.
 */
export async function postEmbeddings(
  url: string,
  apiKey: string,
  body: Record<string, unknown>,
  expected: { count: number; dimensions: number },
  signal?: AbortSignal,
): Promise<EmbeddingResponse> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
    signal,
    cache: "no-store",
  });
  if (!response.ok) {
    // The body may echo input text; keep only the status in errors and logs.
    throw new Error(`embeddings request failed with HTTP ${response.status}`);
  }
  const parsed = responseSchema.parse(await response.json());
  const vectors = [...parsed.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
  if (vectors.length !== expected.count) throw new Error(`expected ${expected.count} embeddings, got ${vectors.length}`);
  for (const v of vectors) {
    if (v.length !== expected.dimensions) throw new Error(`expected ${expected.dimensions} dimensions, got ${v.length}`);
  }
  return { vectors, tokens: parsed.usage?.total_tokens ?? null };
}
