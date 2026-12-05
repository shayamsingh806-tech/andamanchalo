import type { BlockType } from "@/lib/content/blocks";
import { parseRichDoc, richTextLinks, richTextToPlain, type RichDoc } from "@/lib/content/rich-text";
import { collectTodos } from "@/lib/content/todo";
import { DESCRIPTION_MAX, fullTitle, pickDescription, TITLE_MAX } from "@/lib/seo/metadata";
import type { ContentType } from "./entities";

/*
 * The SEO panel's live preview and checklist (spec §11): title and
 * description as search engines will see them, word count, internal links,
 * FAQ count, image alt text and how recently the facts were verified.
 * Pure functions, shared by the server (initial render) and the browser
 * (live updates while typing).
 */

export const STALE_MONTHS = 6;

/** The title a page generates when no SEO title is set (mirrors the page templates). */
export function generatedTitle(type: ContentType, name: string, displayName: string | null, updatedAt: string): string {
  const year = new Date(updatedAt).getUTCFullYear();
  const label = displayName ?? name;
  switch (type) {
    case "region":
      return `${name} Travel Guide ${year}`;
    case "place":
      return `${name} Travel Guide ${year}: Things to Do & Best Time`;
    case "attraction":
      return `${label}: Things to Know Before You Go`;
    case "activity":
      return `${label}: What to Expect, Tips & FAQs`;
    default:
      return name;
  }
}

/** The <title> search engines will show. */
export const serpTitle = (seoTitle: string | null | undefined, generated: string) => (seoTitle?.trim() ? seoTitle.trim() : fullTitle(generated));

/** The meta description: the SEO description, else the verified quick answer or summary. */
export const serpDescription = (seoDescription: string | null | undefined, quickAnswer: string | null | undefined, summary: string | null | undefined) =>
  pickDescription(seoDescription, quickAnswer, summary);

export type CheckStatus = "pass" | "warn" | "fail";

export interface CheckItem {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface ChecklistInput {
  type: ContentType;
  seoTitle: string | null;
  generatedTitle: string;
  seoDescription: string | null;
  summary: string | null;
  quickAnswer: string | null;
  body: unknown;
  blocks: Array<{ type: BlockType; data: unknown; heading: string | null; verifiedAt: string | null; needsVerification: boolean }>;
  faqs: Array<{ question: string; answer: string; verifiedAt: string | null; needsVerification: boolean }>;
  /** Alt text of every image the page shows (hero, social image, galleries). */
  imageAlts: string[];
  hasHero: boolean;
  hasAuthor: boolean;
  noindex: boolean;
  now?: Date;
}

/** Every string in a block's data (excluding option values like modes and months). */
function blockText(type: BlockType, data: unknown): string {
  if (type === "rich_text") return richTextToPlain(parseRichDoc((data as { doc?: unknown })?.doc));
  const out: string[] = [];
  const walk = (v: unknown, key?: string) => {
    if (typeof v === "string") {
      if (!["mode", "level", "verdict"].includes(key ?? "")) out.push(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(data);
  return out.join(" ");
}

export const countWords = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** Words a reader sees: body, quick answer, fact blocks and FAQs. */
export function pageWordCount(input: Pick<ChecklistInput, "body" | "quickAnswer" | "blocks" | "faqs">): number {
  const body = richTextToPlain(parseRichDoc(input.body));
  const blocks = input.blocks.map((b) => `${b.heading ?? ""} ${blockText(b.type, b.data)}`).join(" ");
  const faqs = input.faqs.map((f) => `${f.question} ${f.answer}`).join(" ");
  return countWords(`${input.quickAnswer ?? ""} ${body} ${blocks} ${faqs}`);
}

/** Links to other pages on this site, in the body and rich text blocks. */
export function internalLinkCount(body: unknown, blocks: ChecklistInput["blocks"]): number {
  const docs: Array<RichDoc | null> = [
    parseRichDoc(body),
    ...blocks.filter((b) => b.type === "rich_text").map((b) => parseRichDoc((b.data as { doc?: unknown })?.doc)),
  ];
  return new Set(docs.flatMap((d) => richTextLinks(d)).filter((h) => h.startsWith("/"))).size;
}

const GENERIC_ALT = /^(image|photo|picture|img|dsc|screenshot|untitled)[\s_-]*\d*$|\.(jpe?g|png|webp|avif)$/i;

const FACT_BLOCKS = (t: BlockType) => t !== "map" && t !== "gallery" && t !== "rich_text";

export function seoChecklist(input: ChecklistInput): CheckItem[] {
  const now = input.now ?? new Date();
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - STALE_MONTHS);
  const items: CheckItem[] = [];

  // Title
  const title = serpTitle(input.seoTitle, input.generatedTitle);
  const rawTitle = input.seoTitle?.trim() ?? "";
  items.push(
    rawTitle.length > TITLE_MAX
      ? { id: "title", label: "Title length", status: "fail", detail: `${rawTitle.length} characters; keep it to ${TITLE_MAX}.` }
      : title.length < 30
        ? { id: "title", label: "Title length", status: "warn", detail: `"${title}" is short (${title.length} characters). Aim for 30–60.` }
        : { id: "title", label: "Title length", status: "pass", detail: `${title.length} characters${rawTitle ? "" : " (generated)"}.` },
  );

  // Description
  const desc = input.seoDescription?.trim() ?? "";
  items.push(
    desc.length > DESCRIPTION_MAX
      ? { id: "description", label: "Meta description", status: "fail", detail: `${desc.length} characters; keep it to ${DESCRIPTION_MAX}.` }
      : !desc
        ? { id: "description", label: "Meta description", status: "warn", detail: "None set; the quick answer or summary is used instead." }
        : desc.length < 70
          ? { id: "description", label: "Meta description", status: "warn", detail: `${desc.length} characters. Aim for 70–155.` }
          : { id: "description", label: "Meta description", status: "pass", detail: `${desc.length} characters.` },
  );

  // Word count
  const words = pageWordCount(input);
  const target = input.type === "guide" ? 1000 : input.type === "country" ? 150 : 400;
  items.push({
    id: "words",
    label: "Word count",
    status: words >= target ? "pass" : words >= target / 2 ? "warn" : "fail",
    detail: `${words.toLocaleString("en-IN")} words (aim for ${target.toLocaleString("en-IN")}+ for this kind of page).`,
  });

  // Internal links
  const links = internalLinkCount(input.body, input.blocks);
  items.push({
    id: "links",
    label: "Internal links",
    status: links >= 3 ? "pass" : links >= 1 ? "warn" : "fail",
    detail: `${links} link${links === 1 ? "" : "s"} to other pages on the site in the text (aim for 3+). Related links are added automatically too.`,
  });

  // FAQs
  const liveFaqs = input.faqs.filter((f) => !collectTodos([f.question, f.answer]).length).length;
  items.push({
    id: "faqs",
    label: "FAQs",
    status: liveFaqs >= 3 ? "pass" : liveFaqs >= 1 ? "warn" : "fail",
    detail: `${liveFaqs} question${liveFaqs === 1 ? "" : "s"} shown on the live site (aim for 3–8)${input.faqs.length > liveFaqs ? `; ${input.faqs.length - liveFaqs} hidden by placeholders` : ""}.`,
  });

  // Images and alt text
  const badAlt = input.imageAlts.filter((a) => a.trim().length < 5 || GENERIC_ALT.test(a.trim()));
  items.push(
    !input.hasHero
      ? { id: "alt", label: "Images and alt text", status: "warn", detail: "No hero image yet (Images tab)." }
      : badAlt.length
        ? { id: "alt", label: "Images and alt text", status: "fail", detail: `${badAlt.length} image${badAlt.length === 1 ? " has" : "s have"} missing or generic alt text.` }
        : { id: "alt", label: "Images and alt text", status: "pass", detail: `${input.imageAlts.length} image${input.imageAlts.length === 1 ? "" : "s"}, all described.` },
  );

  // Verified facts
  const facts = [
    ...input.blocks.filter((b) => FACT_BLOCKS(b.type)).map((b) => ({ v: b.verifiedAt, needs: b.needsVerification })),
    ...input.faqs.map((f) => ({ v: f.verifiedAt, needs: f.needsVerification })),
  ];
  const stale = facts.filter((f) => f.needs || !f.v || new Date(f.v) < cutoff).length;
  items.push(
    facts.length === 0
      ? { id: "verified", label: "Verified dates", status: "warn", detail: "No fact blocks or FAQs yet." }
      : stale === 0
        ? { id: "verified", label: "Verified dates", status: "pass", detail: `All ${facts.length} facts verified in the last ${STALE_MONTHS} months.` }
        : {
            id: "verified",
            label: "Verified dates",
            status: stale === facts.length ? "fail" : "warn",
            detail: `${stale} of ${facts.length} facts not verified in the last ${STALE_MONTHS} months (or flagged).`,
          },
  );

  // Placeholders
  const todos = collectTodos([input.quickAnswer, input.summary, input.blocks.map((b) => b.data), input.faqs]);
  items.push(
    todos.length
      ? { id: "todos", label: "Placeholders", status: "warn", detail: `${todos.length} TODO-VERIFY placeholder${todos.length === 1 ? "" : "s"}; hidden on the live site until replaced.` }
      : { id: "todos", label: "Placeholders", status: "pass", detail: "No TODO-VERIFY placeholders." },
  );

  items.push(
    input.quickAnswer?.trim()
      ? { id: "answer", label: "Quick answer", status: "pass", detail: "Set." }
      : { id: "answer", label: "Quick answer", status: "warn", detail: "Add a direct answer for the top of the page (and AI answers)." },
  );
  items.push(
    input.hasAuthor
      ? { id: "author", label: "Author byline", status: "pass", detail: "Set." }
      : { id: "author", label: "Author byline", status: "warn", detail: "No author; the team is credited." },
  );
  if (input.noindex) items.push({ id: "noindex", label: "Indexing", status: "warn", detail: "noindex is on: search engines will not list this page." });
  return items;
}
