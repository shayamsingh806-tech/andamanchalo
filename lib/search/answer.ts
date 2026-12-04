import "server-only";

import { runAfter } from "@/lib/after";
import { getAiProvider } from "@/lib/ai/provider";
import type { StreamOutcome } from "@/lib/ai/types";
import { getStaticSupabase } from "@/lib/supabase/static";
import { readCachedAnswer, writeCachedAnswer, type CachedAnswer } from "./cache";
import { createCitationFilter, tidyAnswer } from "./citations";
import { excerpt } from "./excerpt";
import { NO_ANSWER, answerSystemPrompt, answerUserMessage, mockAnswer, type AnswerSource } from "./prompts";
import { takeAiQuota } from "./quota";
import type { Requester } from "./requester";
import { ticketsAreTrusted, type AnswerTicket } from "./ticket";
import type { AnswerEvent, AnswerStatus, SearchEntity } from "./types";

/** Hard cap on streamed answer text; the prompt asks for 2-4 sentences (~600 chars). */
export const MAX_ANSWER_CHARS = 1500;
const EXCERPT_CHARS = 1800;

interface SourceDoc extends AnswerSource {
  entityType: SearchEntity;
  entityId: string;
}

/** The ticket's documents, in its order, with the excerpt most relevant to the query. */
async function loadSources(ticket: AnswerTicket): Promise<SourceDoc[]> {
  const supabase = getStaticSupabase();
  if (!supabase || ticket.ids.length === 0) return [];
  const { data, error } = await supabase
    .from("search_documents")
    .select("id, entity_type, entity_id, title, url, summary, body_text")
    .in("id", ticket.ids);
  if (error) throw new Error(`answer sources: ${error.message}`);
  const byId = new Map((data ?? []).map((d) => [d.id, d]));
  return ticket.ids
    .map((id) => byId.get(id))
    .filter((d) => d !== undefined)
    .map((d, i) => ({
      n: i + 1,
      title: d.title,
      url: d.url,
      text: excerpt([d.summary, d.body_text].filter(Boolean).join("\n"), ticket.q, EXCERPT_CHARS),
      entityType: d.entity_type,
      entityId: d.entity_id,
    }));
}

type Send = (event: AnswerEvent) => void;

function replay(cached: CachedAnswer, send: Send): void {
  send({ type: "sources", sources: cached.sources });
  if (cached.status === "ok") send({ type: "text", text: cached.text });
  send({ type: "done", status: cached.status, cached: true });
}

/**
 * Produce the answer card's events. Grounding is enforced here, not only in
 * the prompt: citation numbers that aren't one of the sources are removed
 * as the text streams, and an answer that cites nothing is withdrawn
 * ("no_answer") at the end.
 */
async function produce(ticket: AnswerTicket, who: Requester, signal: AbortSignal, send: Send): Promise<void> {
  const ai = getAiProvider();
  if (!ai) return send({ type: "done", status: "disabled" });

  if (ticket.cacheable) {
    const cached = await readCachedAnswer(ticket.q);
    if (cached) return replay(cached, send);
  }
  if (ticket.ids.length === 0) return send({ type: "done", status: "no_results" });
  if (!(await takeAiQuota("answer", who))) return send({ type: "done", status: "rate_limited" });

  const sources = await loadSources(ticket);
  if (sources.length === 0) return send({ type: "done", status: "no_results" });
  const refs = sources.map(({ n, title, url }) => ({ n, title, url }));
  send({ type: "sources", sources: refs });

  const filter = createCitationFilter(new Set(sources.map((s) => s.n)));
  const stream = ai.streamText({
    system: answerSystemPrompt(),
    prompt: answerUserMessage(ticket.q, sources),
    maxTokens: 4096,
    firstTokenTimeoutMs: 8000,
    totalTimeoutMs: 25_000,
    signal,
    meta: { feature: "search_answer", userId: who.userId, ipHash: who.ipHash },
    mock: () => mockAnswer(sources),
  });

  // Hold the first few characters back until we know the reply isn't NO_ANSWER.
  let head = "";
  let decided = false;
  let noAnswer = false;
  let text = "";
  let truncated = false;
  const emit = (chunk: string) => {
    const safe = filter.push(chunk);
    if (!safe) return;
    text += safe;
    send({ type: "text", text: safe });
  };

  let step = await stream.next();
  while (!step.done) {
    const delta = step.value;
    if (!decided) {
      head += delta;
      const start = head.trimStart();
      if (start.length >= NO_ANSWER.length || !NO_ANSWER.startsWith(start)) {
        decided = true;
        noAnswer = start.startsWith(NO_ANSWER);
        if (noAnswer) break;
        emit(start);
      }
    } else {
      emit(delta);
    }
    if (text.length > MAX_ANSWER_CHARS) {
      truncated = true;
      break;
    }
    step = await stream.next();
  }
  let outcome: StreamOutcome | null = null;
  if (step.done) outcome = step.value;
  else await stream.return(undefined as never); // left early: the provider aborts the request
  if (!decided && head.trim()) {
    noAnswer = head.trim().startsWith(NO_ANSWER);
    if (!noAnswer) emit(head.trimStart());
  }
  const rest = filter.flush();
  if (rest && !noAnswer) {
    text += rest;
    send({ type: "text", text: rest });
  }

  let status: AnswerStatus;
  if (noAnswer) status = "no_answer";
  else if (outcome?.status === "timeout") status = "timeout";
  else if (outcome && outcome.status !== "ok" && !truncated) status = "error";
  else if (filter.cited().length === 0) status = "no_answer"; // nothing grounded: withdraw it
  else status = "ok";
  send({ type: "done", status });

  if (ticket.cacheable && ticketsAreTrusted() && (status === "ok" || status === "no_answer")) {
    const answer: CachedAnswer = { status, text: status === "ok" ? tidyAnswer(text) : "", sources: refs };
    const pageRefs = sources.map((s) => ({ type: s.entityType, id: s.entityId, url: s.url }));
    runAfter(() => writeCachedAnswer(ticket.q, answer, pageRefs, ai.model()));
  }
}

/** The answer as an NDJSON stream (one AnswerEvent per line). */
export function answerStream(ticket: AnswerTicket, who: Requester, requestSignal: AbortSignal): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const abort = new AbortController();
  requestSignal.addEventListener("abort", () => abort.abort(), { once: true });

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send: Send = (event) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false; // the visitor left
        }
      };
      try {
        await produce(ticket, who, abort.signal, send);
      } catch (e) {
        console.error(`answer failed: ${e instanceof Error ? e.message : String(e)}`);
        send({ type: "done", status: "error" });
      } finally {
        if (open) controller.close();
      }
    },
    cancel() {
      abort.abort();
    },
  });
}
