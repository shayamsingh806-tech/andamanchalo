import "server-only";

import type {
  AiProvider,
  JsonStreamOutcome,
  JsonStreamRequest,
  StreamOutcome,
  StructuredRequest,
  StructuredResult,
  TextStreamRequest,
} from "./types";

/**
 * AI_PROVIDER=mock: deterministic output with no network calls, for local
 * development and tests. Each call site supplies its own stand-in
 * (`request.mock`), built only from data it already has, so mock output is
 * as grounded as the real thing. Output still goes through the same schema
 * validation and citation checks.
 */
export const mockProvider: AiProvider = {
  name: "mock",

  model: () => "mock",

  async structured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const parsed = req.schema.safeParse(req.mock());
    return parsed.success ? { status: "ok", data: parsed.data } : { status: "error", error: "unparseable" };
  },

  async *streamText(req: TextStreamRequest): AsyncGenerator<string, StreamOutcome> {
    // Word by word, so the streaming UI behaves as it will in production.
    for (const word of req.mock().split(/(?<= )/)) {
      if (req.signal?.aborted) return { status: "error", stopReason: null };
      yield word;
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    return { status: "ok", stopReason: "end_turn" };
  },

  async *streamJson<T>(req: JsonStreamRequest<T>): AsyncGenerator<string, JsonStreamOutcome<T>> {
    const parsed = req.schema.safeParse(req.mock());
    if (!parsed.success) return { status: "error", stopReason: null, data: null };
    // In small chunks, so incremental parsing and the progress UI get exercised.
    const text = JSON.stringify(parsed.data);
    for (let i = 0; i < text.length; i += 40) {
      if (req.signal?.aborted) return { status: "error", stopReason: null, data: null };
      yield text.slice(i, i + 40);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return { status: "ok", stopReason: "end_turn", data: parsed.data };
  },
};
