/** "document" for page chunks, "query" for what a visitor typed (Voyage embeds them differently). */
export type EmbeddingInput = "document" | "query";

export interface EmbeddingsProvider {
  readonly name: "voyage" | "openai" | "mock";
  /** Stored with each chunk; changing it re-embeds every page. */
  readonly model: string;
  readonly dimensions: number;
  /** One vector per text, in order. Throws on failure. */
  embed(texts: string[], input: EmbeddingInput, options?: { signal?: AbortSignal }): Promise<number[][]>;
}
