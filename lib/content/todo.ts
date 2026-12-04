/**
 * TODO-VERIFY handling for content.
 *
 * Seeded and draft content marks every unverified real-world fact with a
 * placeholder saying what is missing. Two spellings are understood:
 *
 *   "[TODO-VERIFY: entry fee]"   bracketed: may sit anywhere in a sentence
 *                                (what todo() produces)
 *   "TODO-VERIFY: entry fee"     unbracketed: runs to the end of the string
 *                                (quick to type in the admin)
 *
 * so "By ferry. [TODO-VERIFY: operators] Book early." keeps both sentences.
 *
 * Rendering rule (components/content/todo-text.tsx): development shows each
 * placeholder as a dashed amber chip; production shows only the verified
 * text, drops wholly-unverified values, and hides FAQ answers that still
 * contain a placeholder (a half answer would mislead).
 */
import { TODO } from "@/lib/site";

export { TODO };

/** "[TODO-VERIFY: <note>]" */
export const todo = (note: string) => `[${TODO} ${note.trim()}]`;

export const hasTodo = (value: string | null | undefined): boolean => Boolean(value?.includes(TODO));

export type TodoSegment = { kind: "text"; text: string } | { kind: "todo"; note: string };

// Bracketed placeholder, or an unbracketed one running to the end.
const PATTERN = /\[TODO-VERIFY:\s*([^\]]*)\]|TODO-VERIFY:\s*([\s\S]*)$/g;

/** Split a value into verified text and placeholder segments, in order. */
export function parseTodo(value: string): TodoSegment[] {
  const segments: TodoSegment[] = [];
  let last = 0;
  for (const match of value.matchAll(PATTERN)) {
    const before = value.slice(last, match.index);
    if (before.trim()) segments.push({ kind: "text", text: before });
    segments.push({ kind: "todo", note: (match[1] ?? match[2] ?? "").trim() });
    last = match.index + match[0].length;
  }
  const rest = value.slice(last);
  if (rest.trim()) segments.push({ kind: "text", text: rest });
  return segments;
}

/**
 * Text ending in a colon right before a placeholder is that placeholder's
 * label ("Fares: [TODO-VERIFY: ferry fares]"). Without its value the label
 * says nothing, so it goes too: back to the end of the previous sentence.
 */
function withoutDanglingLabel(text: string): string {
  const trimmed = text.trimEnd();
  if (!trimmed.endsWith(":")) return text;
  const boundary = Math.max(...[". ", "! ", "? ", "\n"].map((b) => trimmed.lastIndexOf(b)));
  return boundary === -1 ? "" : trimmed.slice(0, boundary + 1);
}

/**
 * The verified text of a value (placeholders removed, with any label that
 * only introduced one), or null when nothing verified remains.
 */
export function verifiedPart(value: string | null | undefined): string | null {
  if (!value) return null;
  const segments = parseTodo(value);
  const text = segments
    .flatMap((s, i) => {
      if (s.kind !== "text") return [];
      return [segments[i + 1]?.kind === "todo" ? withoutDanglingLabel(s.text) : s.text];
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 0 ? text : null;
}

/** Every placeholder note found in a nested value (strings, arrays, objects). */
export function collectTodos(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    if (hasTodo(value)) {
      for (const s of parseTodo(value)) if (s.kind === "todo") out.push(s.note);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectTodos(item, out);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectTodos(item, out);
  }
  return out;
}

/**
 * Whether placeholders are rendered as visible chips. Off in production
 * builds, so unverified facts never reach the public.
 */
export const showTodos = process.env.NODE_ENV !== "production";

/** Text for public, machine-readable output (JSON-LD, llms.txt, meta tags): verified part only. */
export const publicText = (value: string | null | undefined): string | null => verifiedPart(value);

/** Whether a value has anything to show in this build (production drops wholly-unverified values). */
export const isShown = (value: string | null | undefined): boolean =>
  showTodos ? Boolean(value?.trim()) : verifiedPart(value) !== null;
