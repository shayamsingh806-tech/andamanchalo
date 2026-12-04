import type { EmbeddingsProvider } from "./types";

/**
 * EMBEDDINGS_PROVIDER=mock: deterministic "embeddings" by feature hashing
 * (words and word pairs hashed into the vector, then L2-normalised). Texts
 * that share words end up close, which is enough to exercise the vector
 * search path in development and tests. Not semantic: "scuba" and "diving"
 * are unrelated here.
 */
export const MOCK_EMBEDDING_MODEL = "mock-hash-v1";

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function hashEmbedding(text: string, dimensions: number): number[] {
  const words = (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
  const features = [...words, ...words.slice(1).map((w, i) => `${words[i]} ${w}`)];
  const vector = new Array<number>(dimensions).fill(0);
  for (const feature of features) {
    const h = fnv1a(feature);
    vector[h % dimensions]! += h & 0x80000000 ? -1 : 1;
  }
  const norm = Math.hypot(...vector);
  if (norm === 0) {
    vector[0] = 1; // never a zero vector: cosine distance would be undefined
    return vector;
  }
  return vector.map((x) => x / norm);
}

export function mockEmbeddings(dimensions: number): EmbeddingsProvider {
  return {
    name: "mock",
    model: MOCK_EMBEDDING_MODEL,
    dimensions,
    embed: async (texts) => texts.map((t) => hashEmbedding(t, dimensions)),
  };
}
