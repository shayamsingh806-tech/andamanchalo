import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { serverEnv } from "@/lib/env.server";
import { logAiRequest } from "./log";
import type {
  AiCallStatus,
  AiProvider,
  JsonStreamOutcome,
  JsonStreamRequest,
  StreamOutcome,
  StructuredRequest,
  StructuredResult,
  TextStreamRequest,
} from "./types";

/*
 * Claude via the official SDK (server only; the key never reaches the browser).
 *
 * - Thinking: Claude Opus 5.5 always thinks adaptively; we keep it short with
 *   output_config.effort "low" (these are small, latency-sensitive tasks).
 * - Structured output: output_config.format from the zod schema; the SDK
 *   validates the reply (parsed_output) so callers get typed data or an error.
 * - Refusals: `fallbacks: "default"` (beta server-side-fallback-2026-07-01)
 *   retries a policy decline on Anthropic's recommended fallback model; on a
 *   model without fallbacks the request simply runs alone. A final
 *   stop_reason "refusal" is reported as status "refused", never as content.
 * - No SDK retries: callers have hard time limits and their own fallback
 *   (keyword-only search, the quick itinerary planner).
 * - streamJson (itineraries) passes the JSON schema without the SDK's
 *   auto-parse, so a truncated or refused reply ends as a status instead of
 *   an exception; the caller's zod schema validates the finished document.
 */

const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const EFFORT = "low" as const;

let client: Anthropic | null = null;
const sdk = () => (client ??= new Anthropic({ apiKey: serverEnv.ANTHROPIC_API_KEY, maxRetries: 0 }));

function errorStatus(error: unknown, timedOut: boolean): { status: AiCallStatus; code: string } {
  if (timedOut || error instanceof Anthropic.APIConnectionTimeoutError) return { status: "timeout", code: "timeout" };
  if (error instanceof Anthropic.APIUserAbortError) return { status: "error", code: "aborted" };
  if (error instanceof Anthropic.APIError) return { status: "error", code: String(error.status ?? "api_error") };
  return { status: "error", code: error instanceof Error ? error.name : "unknown" };
}

export const anthropicProvider: AiProvider = {
  name: "anthropic",

  model: (fast) => (fast && serverEnv.AI_MODEL_FAST) || serverEnv.AI_MODEL,

  async structured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const model = this.model(req.fast);
    const started = Date.now();
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, req.timeoutMs);
    try {
      const message = await sdk().beta.messages.parse(
        {
          model,
          max_tokens: req.maxTokens,
          betas: [FALLBACK_BETA],
          fallbacks: "default",
          system: req.system,
          messages: [{ role: "user", content: req.prompt }],
          output_config: { effort: EFFORT, format: betaZodOutputFormat(req.schema) },
        },
        { signal: controller.signal, maxRetries: 0 },
      );
      const refused = message.stop_reason === "refusal";
      const data = refused ? null : message.parsed_output;
      const status: AiCallStatus = refused ? "refused" : data == null ? "error" : "ok";
      logAiRequest(req.meta, {
        provider: "anthropic",
        model: message.model,
        status,
        latencyMs: Date.now() - started,
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        cacheReadTokens: message.usage.cache_read_input_tokens,
        stopReason: message.stop_reason,
        errorCode: status === "error" ? "unparseable" : null,
      });
      if (status === "ok") return { status, data: data as T };
      return { status: status as Exclude<AiCallStatus, "ok">, error: status === "error" ? "unparseable" : undefined };
    } catch (error) {
      const { status, code } = errorStatus(error, timedOut);
      logAiRequest(req.meta, { provider: "anthropic", model, status, latencyMs: Date.now() - started, errorCode: code });
      return { status: status as Exclude<AiCallStatus, "ok">, error: code };
    } finally {
      clearTimeout(timer);
    }
  },

  async *streamText(req: TextStreamRequest): AsyncGenerator<string, StreamOutcome> {
    const model = this.model(false);
    const started = Date.now();
    const controller = new AbortController();
    let timedOut = false;
    const timeout = () => {
      timedOut = true;
      controller.abort();
    };
    const onCallerAbort = () => controller.abort();
    req.signal?.addEventListener("abort", onCallerAbort, { once: true });
    let firstToken: ReturnType<typeof setTimeout> | null = setTimeout(timeout, req.firstTokenTimeoutMs);
    const total = setTimeout(timeout, req.totalTimeoutMs);

    const stream = sdk().beta.messages.stream(
      {
        model,
        max_tokens: req.maxTokens,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        system: req.system,
        messages: [{ role: "user", content: req.prompt }],
        output_config: { effort: EFFORT },
      },
      { signal: controller.signal, maxRetries: 0 },
    );

    try {
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          if (firstToken) {
            clearTimeout(firstToken);
            firstToken = null;
          }
          yield event.delta.text;
        }
      }
      const message = await stream.finalMessage();
      const status: AiCallStatus = message.stop_reason === "refusal" ? "refused" : "ok";
      logAiRequest(req.meta, {
        provider: "anthropic",
        model: message.model,
        status,
        latencyMs: Date.now() - started,
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        cacheReadTokens: message.usage.cache_read_input_tokens,
        stopReason: message.stop_reason,
      });
      return { status, stopReason: message.stop_reason };
    } catch (error) {
      const { status, code } = errorStatus(error, timedOut);
      logAiRequest(req.meta, { provider: "anthropic", model, status, latencyMs: Date.now() - started, errorCode: code });
      return { status, stopReason: null };
    } finally {
      if (firstToken) clearTimeout(firstToken);
      clearTimeout(total);
      req.signal?.removeEventListener("abort", onCallerAbort);
      controller.abort(); // stops the HTTP stream if the consumer quit early
    }
  },

  async *streamJson<T>(req: JsonStreamRequest<T>): AsyncGenerator<string, JsonStreamOutcome<T>> {
    const model = this.model(false);
    const started = Date.now();
    const controller = new AbortController();
    let timedOut = false;
    const timeout = () => {
      timedOut = true;
      controller.abort();
    };
    const onCallerAbort = () => controller.abort();
    req.signal?.addEventListener("abort", onCallerAbort, { once: true });
    let firstToken: ReturnType<typeof setTimeout> | null = setTimeout(timeout, req.firstTokenTimeoutMs);
    const total = setTimeout(timeout, req.totalTimeoutMs);
    // Schema only (no `parse`): constrained decoding without the SDK throwing on a bad document.
    const { type, schema } = betaZodOutputFormat(req.schema);

    const stream = sdk().beta.messages.stream(
      {
        model,
        max_tokens: req.maxTokens,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        system: req.system,
        messages: [{ role: "user", content: req.prompt }],
        output_config: { effort: req.effort, format: { type, schema } },
      },
      { signal: controller.signal, maxRetries: 0 },
    );

    let text = "";
    try {
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          if (firstToken) {
            clearTimeout(firstToken);
            firstToken = null;
          }
          text += event.delta.text;
          yield event.delta.text;
        }
      }
      const message = await stream.finalMessage();
      let status: AiCallStatus = message.stop_reason === "refusal" ? "refused" : "ok";
      let data: T | null = null;
      if (status === "ok") {
        try {
          const parsed = req.schema.safeParse(JSON.parse(text));
          if (parsed.success) data = parsed.data;
          else status = "error";
        } catch {
          status = "error";
        }
      }
      logAiRequest(req.meta, {
        provider: "anthropic",
        model: message.model,
        status,
        latencyMs: Date.now() - started,
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        cacheReadTokens: message.usage.cache_read_input_tokens,
        stopReason: message.stop_reason,
        errorCode: status === "error" ? (message.stop_reason === "max_tokens" ? "max_tokens" : "unparseable") : null,
      });
      return { status, stopReason: message.stop_reason, data };
    } catch (error) {
      const { status, code } = errorStatus(error, timedOut);
      logAiRequest(req.meta, { provider: "anthropic", model, status, latencyMs: Date.now() - started, errorCode: code });
      return { status, stopReason: null, data: null };
    } finally {
      if (firstToken) clearTimeout(firstToken);
      clearTimeout(total);
      req.signal?.removeEventListener("abort", onCallerAbort);
      controller.abort();
    }
  },
};
