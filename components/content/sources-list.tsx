import type { Source } from "@/lib/content/blocks";
import { showTodos } from "@/lib/content/todo";
import { formatDate } from "@/lib/format";
import { Section } from "./section";
import { TodoChip } from "./todo-text";

/**
 * Sources / references (spec §4 block 13): the page's sources plus any cited
 * by its blocks, de-duplicated. Development flags pages with no sources yet.
 */
export function SourcesList({ sources }: { sources: Source[] }) {
  const unique = [...new Map(sources.map((s) => [s.url, s])).values()];
  if (unique.length === 0) {
    if (!showTodos) return null;
    return (
      <Section title="Sources and references" id="sources">
        <TodoChip note="official sources (A&N Tourism, ferry operators, IMD) for the facts on this page" />
      </Section>
    );
  }
  return (
    <Section title="Sources and references" id="sources">
      <ol className="list-decimal space-y-1.5 pl-5 text-sm">
        {unique.map((s) => (
          <li key={s.url}>
            <a href={s.url} rel="noopener noreferrer nofollow" target="_blank" className="text-lagoon-700 underline underline-offset-2">
              {s.title}
            </a>
            {s.publisher && <span className="text-muted-foreground">, {s.publisher}</span>}
            {s.accessed && (
              <span className="text-muted-foreground">
                {" "}(accessed <time dateTime={s.accessed}>{formatDate(s.accessed)}</time>)
              </span>
            )}
          </li>
        ))}
      </ol>
    </Section>
  );
}
