/**
 * Split a page's search text into chunks for embedding. Each chunk starts
 * with the page title, so a chunk about "how to get there" still says which
 * place it is about. Splits on line breaks, then sentences, then hard limits;
 * consecutive chunks share a short overlap so a fact cut at a boundary is
 * still whole in one of them.
 */

export interface ChunkOptions {
  /** Target size of a chunk's text, in characters (~4 characters per token). */
  maxChars?: number;
  /** Repeat the previous piece when it is at most this long (and the chunk still fits). */
  overlapChars?: number;
  /** Hard cap on chunks per page (keeps embedding cost bounded). */
  maxChunks?: number;
}

const DEFAULTS: Required<ChunkOptions> = { maxChars: 1500, overlapChars: 300, maxChunks: 24 };

function splitLong(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const sentences = text.match(/[^.!?]+(?:[.!?]+|$)\s*/g) ?? [text];
  const out: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > maxChars) {
      out.push(current.trim());
      current = "";
    }
    if (sentence.length > maxChars) {
      for (let i = 0; i < sentence.length; i += maxChars) out.push(sentence.slice(i, i + maxChars).trim());
      continue;
    }
    current += sentence;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

export function chunkText(title: string, text: string, options: ChunkOptions = {}): string[] {
  const { maxChars, overlapChars, maxChunks } = { ...DEFAULTS, ...options };
  const pieces = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => splitLong(line, maxChars));

  if (pieces.length === 0) return [title.trim()].filter(Boolean);

  const chunks: string[] = [];
  let current: string[] = [];
  let size = 0;
  for (const piece of pieces) {
    if (current.length > 0 && size + piece.length + 1 > maxChars) {
      chunks.push(current.join("\n"));
      const last = current[current.length - 1]!;
      // Overlap: repeat a short last piece, but only if the chunk still fits.
      const overlaps = last.length <= overlapChars && last.length + piece.length + 2 <= maxChars;
      current = overlaps ? [last] : [];
      size = current.reduce((n, p) => n + p.length + 1, 0);
    }
    current.push(piece);
    size += piece.length + 1;
  }
  if (current.length > 0) chunks.push(current.join("\n"));

  return chunks.slice(0, maxChunks).map((chunk) => `${title.trim()}\n${chunk}`);
}
