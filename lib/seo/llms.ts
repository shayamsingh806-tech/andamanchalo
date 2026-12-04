/**
 * /llms.txt and /llms-full.txt (spec §6, format from llmstxt.org).
 *
 * llms.txt lists the key pages with one-line summaries. llms-full.txt adds
 * each page's direct answer, verified key facts, body text and FAQs, so an
 * assistant can quote it without crawling every page.
 *
 * Only verified text is published: placeholders (TODO-VERIFY) are removed,
 * values with nothing verified are dropped, and FAQs that still contain a
 * placeholder are left out entirely (a half answer would mislead). noindex
 * pages are excluded. Pure functions; the route handlers gather the data.
 */
import { findBlock } from "@/lib/content/blocks";
import type { ContentIndex, IndexEntry } from "@/lib/data/index-types";
import type { EditorialPage } from "@/lib/data/pages";
import { hasTodo, publicText } from "@/lib/content/todo";
import { richTextToPlain, type RichDoc } from "@/lib/content/rich-text";
import { routes } from "@/lib/routes";
import { site } from "@/lib/site";

const INTRO =
  "Travel guides, things to do and sample itineraries for the Andaman and Nicobar Islands, India. " +
  "Each page shows when it was last updated, and facts that still need checking are left out until an editor verifies them.";

const abs = (origin: string, path: string) => `${origin.replace(/\/+$/, "")}${path}`;

function linkLine(origin: string, name: string, path: string, note?: string | null): string {
  const text = publicText(note);
  return `- [${name}](${abs(origin, path)})${text ? `: ${text}` : ""}`;
}

const nameOf = (e: IndexEntry) => (e.type === "destination" || e.type === "poi" ? e.label : e.title);

/** The pages llms files cover, grouped as the site's navigation is. */
export function llmsSections(index: ContentIndex) {
  const live = <T extends { noindex: boolean }>(list: T[]) => list.filter((e) => !e.noindex);
  const places = live(index.destinations).filter((d) => d.kind !== "country");
  const pois = live(index.pois);
  return {
    destinations: places,
    thingsToDo: places.filter((p) => p.kind === "place" && pois.some((x) => x.destinationId === p.id)),
    attractions: pois.filter((p) => p.kind === "attraction"),
    activities: pois.filter((p) => p.kind === "activity"),
    guides: live(index.guides),
    itineraries: live(index.itineraries),
  };
}

export function llmsTxt(index: ContentIndex, origin: string): string {
  const s = llmsSections(index);
  const lines: string[] = [`# ${site.name}`, "", `> ${site.description}`, "", INTRO, ""];
  const section = (title: string, items: string[]) => {
    if (items.length > 0) lines.push(`## ${title}`, "", ...items, "");
  };

  section(
    "Destinations",
    s.destinations.map((d) => linkLine(origin, d.label, d.url, d.summary)),
  );
  section("Things to do", [
    ...s.thingsToDo.map((p) => linkLine(origin, `Things to do in ${p.name}`, routes.thingsToDo(p.slug))),
    ...s.attractions.map((p) => linkLine(origin, p.label, p.url, p.summary)),
    ...s.activities.map((p) => linkLine(origin, p.label, p.url, p.summary)),
  ]);
  section(
    "Guides",
    s.guides.map((g) => linkLine(origin, g.title, g.url, g.summary)),
  );
  section(
    "Itineraries",
    s.itineraries.map((i) => linkLine(origin, i.title, i.url, i.summary)),
  );
  section("Optional", [
    `- [Full text of these pages](${abs(origin, "/llms-full.txt")})`,
    `- [Sitemap](${abs(origin, "/sitemap.xml")})`,
  ]);
  return `${lines.join("\n").trimEnd()}\n`;
}

/** What llms-full.txt needs from one page (gathered from the page loaders). */
export interface LlmsPage {
  entry: IndexEntry;
  quickAnswer: string | null;
  summary: string | null;
  /** Key facts block rows. */
  facts: Array<{ label: string; value: string }>;
  /** Key takeaways (guides). */
  takeaways: string[];
  body: RichDoc | null;
  faqs: Array<{ question: string; answer: string }>;
}

/** Body text as Markdown-ish lines; a heading is kept only when verified text follows it. */
export function bodyLines(doc: RichDoc | null): string[] {
  if (!doc) return [];
  const out: string[] = [];
  let pendingHeading: string | null = null;
  for (const node of doc.content) {
    const text = richTextToPlain({ type: "doc", content: [node] });
    if (node.type === "heading") {
      pendingHeading = publicText(text);
      continue;
    }
    const list = node.type === "bulletList" || node.type === "orderedList";
    const verified = text
      .split("\n")
      .map((line) => publicText(line))
      .filter((line): line is string => line !== null)
      .map((line) => (list ? `- ${line}` : line));
    if (verified.length === 0) continue;
    if (pendingHeading) {
      out.push(`### ${pendingHeading}`);
      pendingHeading = null;
    }
    out.push(...verified);
  }
  return out;
}

/**
 * The verified text of one page: direct answer (or summary), key takeaways,
 * key facts, body and FAQs. Shared by llms-full.txt and the search index
 * (lib/search/document.ts), so search never sees a fact the pages hide.
 */
export function pageTextLines(page: LlmsPage): string[] {
  const lines: string[] = [];
  const answer = publicText(page.quickAnswer);
  const summary = publicText(page.summary);
  if (answer) lines.push(answer, "");
  else if (summary) lines.push(summary, "");

  const takeaways = page.takeaways.map(publicText).filter((t): t is string => t !== null);
  if (takeaways.length > 0) lines.push("Key takeaways:", ...takeaways.map((t) => `- ${t}`), "");

  const facts = page.facts.flatMap((f) => {
    const value = publicText(f.value);
    return value ? [`- ${f.label}: ${value}`] : [];
  });
  if (facts.length > 0) lines.push("Key facts:", ...facts, "");

  const body = bodyLines(page.body);
  if (body.length > 0) lines.push(...body, "");

  const faqs = page.faqs.filter((f) => !hasTodo(f.question) && !hasTodo(f.answer));
  if (faqs.length > 0) {
    lines.push("Frequently asked questions:", "");
    for (const f of faqs) lines.push(`Q: ${f.question.trim()}`, `A: ${f.answer.trim()}`, "");
  }
  while (lines.at(-1) === "") lines.pop();
  return lines;
}

export function llmsPageText(page: LlmsPage, origin: string): string {
  const lines: string[] = [`## ${nameOf(page.entry)}`, "", `URL: ${abs(origin, page.entry.url)}`];
  lines.push(`Last updated: ${page.entry.lastModified.slice(0, 10)}`, "");
  lines.push(...pageTextLines(page));
  return lines.join("\n").trimEnd();
}

/** What llms-full.txt and the search index need from a page loader's result. */
export function toLlmsPage(entry: IndexEntry, page: EditorialPage): LlmsPage {
  return {
    entry,
    quickAnswer: page.quickAnswer,
    summary: page.summary,
    facts: findBlock(page.blocks, "key_facts")?.data.rows ?? [],
    takeaways: findBlock(page.blocks, "key_takeaways")?.data.items ?? [],
    body: page.body,
    faqs: page.faqs,
  };
}

export function llmsFullTxt(pages: LlmsPage[], origin: string): string {
  const head = [
    `# ${site.name}: full text`,
    "",
    `> ${site.description}`,
    "",
    INTRO,
    `Page list: ${abs(origin, "/llms.txt")}`,
  ].join("\n");
  return `${[head, ...pages.map((p) => llmsPageText(p, origin))].join("\n\n---\n\n")}\n`;
}
