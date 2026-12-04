/**
 * The generated part of CONTENT_TODO.md: every TODO-VERIFY placeholder in the
 * typed seed, grouped by seed file and page, with the field it sits in.
 *
 * `npm run content:todo` rewrites the section between the markers;
 * tests/unit/content-todo.test.ts fails when the file is out of date, so a
 * new placeholder cannot be added to the seed without being listed.
 */
import { collectTodos, publicText } from "@/lib/content/todo";
import type { ContentSeed, DestinationSeed } from "./types";

export const BEGIN_MARKER = "<!-- BEGIN GENERATED: npm run content:todo (edit the seed, not this section) -->";
export const END_MARKER = "<!-- END GENERATED -->";

interface Item {
  where: string;
  note: string;
}
interface Group {
  title: string;
  items: Item[];
}
interface Section {
  title: string;
  file: string;
  groups: Group[];
}

const FIELD_LABELS: Record<string, string> = {
  quickAnswer: "quick answer",
  displayName: "display name",
  altNames: "other names",
  jobTitle: "job title",
};

/** A label for a field taken from content: its verified text, shortened. */
const shortLabel = (text: string | undefined, fallback: string) => {
  const clean = publicText(text);
  if (!clean) return fallback;
  return clean.length > 70 ? `${clean.slice(0, 69).trimEnd()}…` : clean;
};

/** Placeholders in one seed entity, in field order (nested destinations excluded). */
function entityItems(entity: object): Item[] {
  const items: Item[] = [];
  const add = (where: string, value: unknown) => {
    for (const note of collectTodos(value)) {
      if (!items.some((i) => i.where === where && i.note === note)) items.push({ where, note });
    }
  };
  for (const [key, value] of Object.entries(entity)) {
    if (key === "children") continue;
    if (key === "blocks" && Array.isArray(value)) {
      for (const b of value) {
        const block = `${shortLabel(b.heading, b.type.replace(/_/g, " "))} (${b.type} block)`;
        // Fact tables: name the row, since one block holds many facts.
        const rows: unknown = b.data?.rows;
        if (Array.isArray(rows)) {
          for (const row of rows) add(`${block} → ${shortLabel(row?.label, "row")}`, row);
          add(block, { ...b, data: { ...b.data, rows: [] } });
        } else {
          add(block, b);
        }
      }
    } else if (key === "faqs" && Array.isArray(value)) {
      for (const f of value) add(`FAQ: ${shortLabel(f.question, "question")}`, f);
    } else if (key === "items" && Array.isArray(value)) {
      for (const it of value) add(`day ${it.day}, ${it.slot}`, it);
    } else {
      add(FIELD_LABELS[key] ?? key, value);
    }
  }
  return items;
}

function destinationGroups(node: DestinationSeed): Group[] {
  const own = { title: `${node.displayName ?? node.name} (${node.kind})`, items: entityItems(node) };
  return [own, ...(node.children ?? []).flatMap(destinationGroups)];
}

function sections(seed: ContentSeed, dir: string): Section[] {
  return [
    { title: "Destinations", file: `${dir}/destinations.ts`, groups: destinationGroups(seed.destinations) },
    {
      title: "Attractions and activities",
      file: `${dir}/pois.ts`,
      groups: seed.pois.map((p) => ({ title: `${p.displayName ?? p.name} (${p.kind}, ${p.place})`, items: entityItems(p) })),
    },
    {
      title: "Transfer routes",
      file: `${dir}/transfers.ts`,
      groups: seed.transfers.map((t) => ({ title: `${t.from} to ${t.to} (${t.mode})`, items: entityItems(t) })),
    },
    {
      title: "Guides",
      file: `${dir}/guides.ts`,
      groups: seed.guides.map((g) => ({ title: g.title, items: entityItems(g) })),
    },
    {
      title: "Itineraries",
      file: `${dir}/itineraries.ts`,
      groups: seed.itineraries.map((i) => ({ title: i.title, items: entityItems(i) })),
    },
    {
      title: "Authors",
      file: `${dir}/authors.ts`,
      groups: seed.authors.map((a) => ({ title: a.name, items: entityItems(a) })),
    },
  ];
}

/** Markdown for the generated section (without the markers). */
export function seedTodoMarkdown(seed: ContentSeed, dir = "content/seed/andaman"): string {
  const all = sections(seed, dir).map((s) => ({ ...s, groups: s.groups.filter((g) => g.items.length > 0) }));
  const total = all.reduce((n, s) => n + s.groups.reduce((m, g) => m + g.items.length, 0), 0);
  const pages = all.reduce((n, s) => n + s.groups.length, 0);

  const lines = [
    "## 2. Seeded content",
    "",
    `${total} placeholders on ${pages} seeded pages. Fill one in by editing the seed (or, once a page`,
    "is live, in the admin) with the source and the date you checked it; this list updates on the",
    "next `npm run content:todo`. Production hides every placeholder, and a FAQ whose answer still",
    "has one is not shown at all.",
    "",
    "| Seed file | Pages | Placeholders |",
    "| --- | ---: | ---: |",
    ...all.map(
      (s) => `| ${s.title} | ${s.groups.length} | ${s.groups.reduce((m, g) => m + g.items.length, 0)} |`,
    ),
  ];
  for (const s of all) {
    lines.push("", `### ${s.title}`, "", `Location: \`${s.file}\``);
    if (s.groups.length === 0) lines.push("", "Nothing to verify.");
    for (const g of s.groups) {
      lines.push("", `#### ${g.title}`, "");
      for (const i of g.items) lines.push(`- **${i.where}**: ${i.note}`);
    }
  }
  return lines.join("\n");
}

/** Replace the text between the markers in CONTENT_TODO.md. */
export function replaceGenerated(doc: string, section: string): string {
  const start = doc.indexOf(BEGIN_MARKER);
  const end = doc.indexOf(END_MARKER);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`CONTENT_TODO.md must contain the markers:\n${BEGIN_MARKER}\n${END_MARKER}`);
  }
  return `${doc.slice(0, start + BEGIN_MARKER.length)}\n\n${section}\n\n${doc.slice(end)}`;
}
