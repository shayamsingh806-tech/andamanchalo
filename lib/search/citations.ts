/**
 * Server-side citation check for streamed AI answers.
 *
 * The model cites sources as [2] or [1, 3]. Text passes through as it
 * streams, except citation markers: a marker is held back until it is
 * complete, then kept only with the numbers that are real retrieved sources
 * (others are removed; a marker with none left disappears). Brackets that
 * aren't citations pass through unchanged.
 */

/** Longest unfinished "[..." we wait for before treating "[" as plain text. */
const MAX_MARKER = 24;
const MARKER = /^\s*\d{1,3}(?:\s*,\s*\d{1,3})*\s*$/;

export interface CitationFilter {
  /** Feed a chunk of model text; returns the text that is safe to send now. */
  push(text: string): string;
  /** End of stream: returns whatever was held back. */
  flush(): string;
  /** Source numbers cited so far (valid ones only), in first-cited order. */
  cited(): number[];
}

export function createCitationFilter(valid: ReadonlySet<number>): CitationFilter {
  let pending = "";
  const cited: number[] = [];

  function drain(final: boolean): string {
    let out = "";
    for (;;) {
      const open = pending.indexOf("[");
      if (open === -1) {
        out += pending;
        pending = "";
        return out;
      }
      out += pending.slice(0, open);
      pending = pending.slice(open);
      const close = pending.indexOf("]");
      if (close === -1) {
        if (!final && pending.length < MAX_MARKER) return out; // wait for the rest
        out += "[";
        pending = pending.slice(1);
        continue;
      }
      const inner = pending.slice(1, close);
      if (MARKER.test(inner)) {
        const keep = [...new Set(inner.split(",").map((n) => Number(n.trim())))].filter((n) => valid.has(n));
        for (const n of keep) if (!cited.includes(n)) cited.push(n);
        if (keep.length > 0) out += `[${keep.join(", ")}]`;
      } else {
        out += pending.slice(0, close + 1);
      }
      pending = pending.slice(close + 1);
    }
  }

  return {
    push: (text) => {
      pending += text;
      return drain(false);
    },
    flush: () => drain(true),
    cited: () => [...cited],
  };
}

/** Tidy spacing left where a citation was removed: "beach [9]." -> "beach." */
export const tidyAnswer = (text: string): string =>
  text.replace(/[ \t]+([.,;:!?])/g, "$1").replace(/[ \t]{2,}/g, " ").trim();
