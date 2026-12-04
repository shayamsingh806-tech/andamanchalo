import { isShown } from "@/lib/content/todo";
import { TodoText } from "./todo-text";

/**
 * The Quick Answer box (AEO): a 40-60 word direct answer near the top of the
 * page, in plain HTML so answer engines can quote it.
 */
export function QuickAnswer({ text, question }: { text: string | null; question?: string }) {
  if (!isShown(text)) return null;
  return (
    <aside aria-label="Quick answer" className="rounded-2xl border-l-4 border-lagoon bg-lagoon-50 p-5 sm:p-6">
      <p className="text-xs font-semibold tracking-wide text-lagoon-700 uppercase">Quick answer</p>
      {question && <p className="mt-1 font-heading font-semibold text-ink">{question}</p>}
      <p className="mt-2 text-base leading-7 text-ink/90 sm:text-lg">
        <TodoText value={text} />
      </p>
    </aside>
  );
}
