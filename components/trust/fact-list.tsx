import type { ReactNode } from "react";
import { TodoChip } from "@/components/content/todo-text";
import { showTodos } from "@/lib/content/todo";
import { isTodo, TODO } from "@/lib/site";

/*
 * A definition list of business facts (licences, contact details). A row
 * whose value is still a TODO-VERIFY placeholder shows a chip in
 * development and is left out in production, so visitors never see a label
 * with nothing after it.
 */

export interface FactRow {
  label: string;
  value: string;
  /** How to show a verified value (a link, say). Defaults to the text. */
  render?: (value: string) => ReactNode;
}

export function visibleFacts(rows: FactRow[]): FactRow[] {
  return showTodos ? rows : rows.filter((r) => !isTodo(r.value));
}

export function FactList({ rows, className }: { rows: FactRow[]; className?: string }) {
  const shown = visibleFacts(rows);
  if (shown.length === 0) return null;
  return (
    <dl className={className ?? "grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]"}>
      {shown.map((row) => (
        <div key={row.label} className="contents">
          <dt className="font-medium">{row.label}</dt>
          <dd className="text-muted-foreground">
            {isTodo(row.value) ? (
              <TodoChip note={row.value.replace(TODO, "").trim()} />
            ) : row.render ? (
              row.render(row.value)
            ) : (
              row.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
