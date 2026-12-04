import { Fragment } from "react";
import { hasTodo, parseTodo, showTodos, verifiedPart } from "@/lib/content/todo";

/** Visible placeholder chip (development builds only). */
export function TodoChip({ note }: { note: string }) {
  return (
    <span
      className="mx-0.5 inline-flex items-center rounded-sm border border-dashed border-warning bg-warning/10 px-1.5 py-0.5 align-baseline font-mono text-[0.7rem] leading-snug text-warning"
      title="Unverified fact: listed in CONTENT_TODO.md"
    >
      TODO-VERIFY: {note}
    </span>
  );
}

/**
 * Text that may contain TODO-VERIFY placeholders (see lib/content/todo.ts).
 * Development: placeholders render as chips in place. Production: only the
 * verified text renders, and nothing at all when no verified text remains.
 */
export function TodoText({ value }: { value: string | null | undefined }) {
  if (!value) return null;
  if (!hasTodo(value)) return <>{value}</>;
  if (!showTodos) {
    const text = verifiedPart(value);
    return text ? <>{text}</> : null;
  }
  return (
    <>
      {parseTodo(value).map((s, i) =>
        s.kind === "text" ? <Fragment key={i}>{s.text}</Fragment> : <TodoChip key={i} note={s.note} />,
      )}
    </>
  );
}
