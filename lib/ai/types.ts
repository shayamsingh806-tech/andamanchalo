import type { z } from "zod";
import type { Enums } from "@/lib/supabase/database.types";

export type AiFeature = Enums<"ai_feature">;

/** Who a call is for, recorded in ai_requests (no raw IP: a keyed hash). */
export interface AiCallMeta {
  feature: AiFeature;
  userId?: string | null;
  ipHash?: string | null;
}

/**
 * ok: usable output. timeout: no answer within the time limit. refused: the
 * model (and its fallback) declined. error: anything else (network, API
 * error, output that failed validation).
 */
export type AiCallStatus = "ok" | "timeout" | "refused" | "error";

export interface StructuredRequest<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  maxTokens: number;
  timeoutMs: number;
  /** Use AI_MODEL_FAST when set (short extraction tasks). */
  fast?: boolean;
  meta: AiCallMeta;
  /** Deterministic output for the mock provider (AI_PROVIDER=mock). */
  mock: () => T;
}

export type StructuredResult<T> = { status: "ok"; data: T } | { status: Exclude<AiCallStatus, "ok">; error?: string };

export interface TextStreamRequest {
  system: string;
  prompt: string;
  maxTokens: number;
  /** Abort when nothing has arrived after this long. */
  firstTokenTimeoutMs: number;
  /** Abort the whole call after this long. */
  totalTimeoutMs: number;
  /** Caller cancels (e.g. the visitor navigated away). */
  signal?: AbortSignal;
  meta: AiCallMeta;
  /** Deterministic text for the mock provider. */
  mock: () => string;
}

export interface StreamOutcome {
  status: AiCallStatus;
  stopReason: string | null;
}

/** How hard the model thinks (output_config.effort). */
export type AiEffort = "low" | "medium" | "high";

/**
 * A streamed structured reply: text deltas of one JSON document matching
 * `schema` (so callers can act on parts as they complete), then the whole
 * document validated.
 */
export interface JsonStreamRequest<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  maxTokens: number;
  effort: AiEffort;
  /** Abort when no output text has arrived after this long (thinking comes first). */
  firstTokenTimeoutMs: number;
  totalTimeoutMs: number;
  signal?: AbortSignal;
  meta: AiCallMeta;
  /** Deterministic document for the mock provider. */
  mock: () => T;
}

export interface JsonStreamOutcome<T> extends StreamOutcome {
  /** The validated document when status is "ok". */
  data: T | null;
}

export interface AiProvider {
  readonly name: "anthropic" | "mock";
  model(fast?: boolean): string;
  structured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>>;
  /** Yields text deltas; the generator's return value says how it ended. */
  streamText(request: TextStreamRequest): AsyncGenerator<string, StreamOutcome>;
  /** Yields JSON text deltas; the return value carries the validated document. */
  streamJson<T>(request: JsonStreamRequest<T>): AsyncGenerator<string, JsonStreamOutcome<T>>;
}
