import "server-only";

import { logAiRequest } from "@/lib/ai/log";
import { features, serverEnv } from "@/lib/env.server";
import { postEmbeddings } from "./http";
import { mockEmbeddings } from "./mock";
import type { EmbeddingInput, EmbeddingsProvider } from "./types";

export type { EmbeddingInput, EmbeddingsProvider } from "./types";

/*
 * Embedding providers (EMBEDDINGS_PROVIDER):
 *   voyage  POST https://api.voyageai.com/v1/embeddings, default model voyage-4,
 *           input_type "document"/"query", output_dimension 1024
 *   openai  POST https://api.openai.com/v1/embeddings, default model
 *           text-embedding-3-small, dimensions 1024
 *   mock    feature hashing, no network (development and tests)
 * The database column is vector(1024): EMBEDDINGS_DIMENSIONS must match.
 */

const BATCH = 64; // inputs per request, well inside both providers' limits

function http(
  name: "voyage" | "openai",
  url: string,
  model: string,
  body: (texts: string[], input: EmbeddingInput) => Record<string, unknown>,
): EmbeddingsProvider {
  const dimensions = serverEnv.EMBEDDINGS_DIMENSIONS;
  return {
    name,
    model,
    dimensions,
    async embed(texts, input, options) {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += BATCH) {
        const batch = texts.slice(i, i + BATCH);
        const started = Date.now();
        try {
          const { vectors, tokens } = await postEmbeddings(
            url,
            serverEnv.EMBEDDINGS_API_KEY!,
            body(batch, input),
            { count: batch.length, dimensions },
            options?.signal,
          );
          logAiRequest(
            { feature: "embeddings" },
            { provider: name, model, status: "ok", latencyMs: Date.now() - started, inputTokens: tokens },
          );
          out.push(...vectors);
        } catch (error) {
          const aborted = options?.signal?.aborted;
          logAiRequest(
            { feature: "embeddings" },
            {
              provider: name,
              model,
              status: aborted ? "timeout" : "error",
              latencyMs: Date.now() - started,
              errorCode: error instanceof Error ? error.message.slice(0, 100) : "unknown",
            },
          );
          throw error;
        }
      }
      return out;
    },
  };
}

/** The configured provider, or null when embeddings are off (search is then keyword-only). */
export function getEmbeddingsProvider(): EmbeddingsProvider | null {
  if (!features.embeddings) return null;
  const dimensions = serverEnv.EMBEDDINGS_DIMENSIONS;
  switch (serverEnv.EMBEDDINGS_PROVIDER) {
    case "mock":
      return mockEmbeddings(dimensions);
    case "openai": {
      const model = serverEnv.EMBEDDINGS_MODEL ?? "text-embedding-3-small";
      return http("openai", "https://api.openai.com/v1/embeddings", model, (input) => ({
        model,
        input,
        dimensions,
      }));
    }
    case "voyage": {
      const model = serverEnv.EMBEDDINGS_MODEL ?? "voyage-4";
      return http("voyage", "https://api.voyageai.com/v1/embeddings", model, (input, inputType) => ({
        model,
        input,
        input_type: inputType,
        output_dimension: dimensions,
      }));
    }
  }
}
