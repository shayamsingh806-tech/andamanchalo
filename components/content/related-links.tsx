import type { ContentIndex, IndexEntry } from "@/lib/data/index-types";
import { relatedEntries } from "@/lib/related";
import { CardGrid, EntryCard } from "./cards";
import { Section } from "./section";

/**
 * Related places and internal links (spec §4 block 14), ranked by the
 * related engine (same region, shared tags, nearby coordinates).
 */
export function RelatedLinks({
  index,
  target,
  types,
  title,
  max = 6,
  id = "related",
}: {
  index: ContentIndex;
  target: IndexEntry;
  types: Array<IndexEntry["type"]>;
  title: string;
  max?: number;
  /** Anchor id; give a second list on the same page its own. */
  id?: string;
}) {
  const related = relatedEntries(index, target, types, max);
  if (related.length === 0) return null;
  const names = new Map(index.destinations.map((d) => [d.id, d.name]));
  const placeNames = (ids: string[]) => ids.map((id) => names.get(id)).filter((n): n is string => Boolean(n));
  return (
    <Section title={title} id={id}>
      <CardGrid>
        {related.map(({ entry }) => (
          <li key={`${entry.type}:${entry.id}`}>
            <EntryCard entry={entry} placeNames={placeNames} />
          </li>
        ))}
      </CardGrid>
    </Section>
  );
}
