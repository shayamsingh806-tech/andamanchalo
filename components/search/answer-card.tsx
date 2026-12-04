"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { tidyAnswer } from "@/lib/search/citations";
import type { AnswerEvent, AnswerSourceRef, AnswerStatus } from "@/lib/search/types";
import { routes } from "@/lib/routes";

/*
 * The AI answer card on /search. It streams from /api/search/answer
 * (NDJSON) and only ever shows text built from the results on the page,
 * with each claim linked to the page it came from. Anything other than a
 * grounded answer is replaced by a short, honest message; the results
 * below never depend on it.
 */

type Phase = "loading" | "streaming" | AnswerStatus;

const MESSAGES: Partial<Record<AnswerStatus, string>> = {
  no_answer: "Our pages don't answer this yet. The results below may still help.",
  rate_limited: "You've reached this hour's limit for AI answers. Search results still work as usual.",
  timeout: "The AI answer took too long this time. The results below are unaffected.",
  error: "The AI answer isn't available right now. The results below are unaffected.",
};

const CITATION = /\[(\d{1,3}(?:,\s*\d{1,3})*)\]/g;

/** Answer text with [n] markers turned into links to the cited pages. */
function AnswerText({ text, sources }: { text: string; sources: AnswerSourceRef[] }) {
  const byNumber = new Map(sources.map((s) => [s.n, s]));
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(CITATION)) {
    parts.push(text.slice(last, match.index));
    const numbers = match[1]!.split(",").map((n) => Number(n.trim()));
    parts.push(
      <sup key={match.index} className="ml-0.5 whitespace-nowrap">
        {numbers.map((n, i) => {
          const source = byNumber.get(n);
          return source ? (
            <Link
              key={n}
              href={source.url}
              title={source.title}
              aria-label={`Source ${n}: ${source.title}`}
              className="mx-px rounded bg-lagoon-50 px-1 text-[0.7rem] font-semibold text-lagoon-700 no-underline hover:bg-lagoon/20"
            >
              {n}
            </Link>
          ) : (
            <span key={`${n}-${i}`}>{n}</span>
          );
        })}
      </sup>,
    );
    last = (match.index ?? 0) + match[0].length;
  }
  parts.push(text.slice(last));
  return <p className="leading-relaxed text-ink">{parts}</p>;
}

export function AnswerCard({ ticket }: { ticket: string }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [text, setText] = useState("");
  const [sources, setSources] = useState<AnswerSourceRef[]>([]);

  useEffect(() => {
    // A new ticket remounts the card (key={ticket}), so state starts fresh.
    const controller = new AbortController();

    (async () => {
      const response = await fetch("/api/search/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        setPhase("error");
        return;
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as AnswerEvent;
          if (event.type === "sources") setSources(event.sources);
          else if (event.type === "text") {
            setPhase("streaming");
            setText((t) => t + event.text);
          } else {
            finished = true;
            setPhase(event.status);
          }
        }
      }
      if (!finished) setPhase("error");
    })().catch((e: unknown) => {
      if (!controller.signal.aborted) {
        console.error("answer card:", e);
        setPhase("error");
      }
    });

    return () => controller.abort();
  }, [ticket]);

  // Nothing to answer from, or AI is off: no card at all.
  if (phase === "no_results" || phase === "disabled") return null;

  const streaming = phase === "loading" || phase === "streaming";
  const message = MESSAGES[phase as AnswerStatus];
  const answerText = tidyAnswer(text);
  const cited = new Set([...answerText.matchAll(CITATION)].flatMap((m) => m[1]!.split(",").map((n) => Number(n.trim()))));
  const citedSources = sources.filter((s) => cited.has(s.n));

  return (
    <section
      aria-labelledby="ai-answer-heading"
      aria-busy={streaming}
      aria-live="polite"
      className="rounded-xl border border-lagoon/20 bg-lagoon-50/40 p-4 sm:p-5"
    >
      <h2 id="ai-answer-heading" className="flex items-center gap-2 text-sm font-semibold text-lagoon-700">
        <Sparkles className="size-4" aria-hidden /> Quick answer
      </h2>

      <div className="mt-2">
        {phase === "loading" && (
          <div className="space-y-2" aria-hidden>
            <div className="h-3 w-full animate-pulse rounded bg-lagoon/15" />
            <div className="h-3 w-11/12 animate-pulse rounded bg-lagoon/15" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-lagoon/15" />
          </div>
        )}
        {(phase === "streaming" || phase === "ok") && <AnswerText text={answerText} sources={sources} />}
        {message && <p className="text-sm text-muted-foreground">{message}</p>}
        {phase === "no_answer" && (
          <p className="mt-1 text-sm">
            <Link href={routes.contact} className="font-semibold text-lagoon-700 hover:underline">
              Ask our team
            </Link>
          </p>
        )}
      </div>

      {phase === "ok" && citedSources.length > 0 && (
        <div className="mt-3 border-t border-lagoon/20 pt-3">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">From these pages</h3>
          <ol className="mt-1 space-y-0.5 text-sm">
            {citedSources.map((s) => (
              <li key={s.n}>
                <span className="text-muted-foreground">{s.n}.</span>{" "}
                <Link href={s.url} className="text-lagoon-700 hover:underline">
                  {s.title}
                </Link>
              </li>
            ))}
          </ol>
        </div>
      )}

      {(phase === "streaming" || phase === "ok") && (
        <p className="mt-3 text-xs text-muted-foreground">
          Written by AI from our pages only. Prices, timings and rules change: check the linked page before you travel.
        </p>
      )}
    </section>
  );
}
