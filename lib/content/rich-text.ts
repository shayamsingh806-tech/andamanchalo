/**
 * Rich text is stored as Tiptap/ProseMirror JSON (`body` columns, `rich_text`
 * blocks). This module validates the subset we render and extracts plain
 * text (for llms-full.txt, search documents and reading time). Rendering is
 * done on the server by components/content/rich-text.tsx, so no editor code
 * ships to the browser.
 */
import { z } from "zod";

export type RichMark =
  | { type: "bold" }
  | { type: "italic" }
  | { type: "code" }
  | { type: "link"; attrs: { href: string } };

export type RichNode =
  | { type: "text"; text: string; marks?: RichMark[] }
  | { type: "hardBreak" }
  | { type: "horizontalRule" }
  | { type: "paragraph"; content?: RichNode[] }
  | { type: "heading"; attrs: { level: 2 | 3 | 4 }; content?: RichNode[] }
  | { type: "bulletList" | "orderedList" | "listItem" | "blockquote"; content?: RichNode[] };

export interface RichDoc {
  type: "doc";
  content: RichNode[];
}

/** Internal paths or https links only (no javascript:, data:, http:). */
const href = z.string().refine((v) => /^\/(?!\/)/.test(v) || /^https:\/\//.test(v), "Links must be internal paths or https URLs");

const mark: z.ZodType<RichMark> = z.union([
  z.object({ type: z.literal("bold") }),
  z.object({ type: z.literal("italic") }),
  z.object({ type: z.literal("code") }),
  z.object({ type: z.literal("link"), attrs: z.object({ href }) }),
]);

const node: z.ZodType<RichNode> = z.lazy(() =>
  z.union([
    z.object({ type: z.literal("text"), text: z.string().min(1), marks: z.array(mark).optional() }),
    z.object({ type: z.literal("hardBreak") }),
    z.object({ type: z.literal("horizontalRule") }),
    z.object({ type: z.literal("paragraph"), content: z.array(node).optional() }),
    z.object({
      type: z.literal("heading"),
      attrs: z.object({ level: z.union([z.literal(2), z.literal(3), z.literal(4)]) }),
      content: z.array(node).optional(),
    }),
    z.object({
      type: z.enum(["bulletList", "orderedList", "listItem", "blockquote"]),
      content: z.array(node).optional(),
    }),
  ]),
);

export const richDocSchema: z.ZodType<RichDoc> = z.object({ type: z.literal("doc"), content: z.array(node) });

/** Parse stored JSON; returns null (and the page skips the body) when invalid. */
export function parseRichDoc(value: unknown): RichDoc | null {
  if (value == null) return null;
  const result = richDocSchema.safeParse(value);
  if (!result.success) {
    console.error("Invalid rich text document", result.error.issues.slice(0, 3));
    return null;
  }
  return result.data;
}

const BLOCK_NODES = new Set(["paragraph", "heading", "listItem", "blockquote"]);

/** Plain text with one line per block-level node. */
export function richTextToPlain(doc: RichDoc | null): string {
  if (!doc) return "";
  const lines: string[] = [];
  let current = "";
  const walk = (n: RichNode) => {
    if (n.type === "text") current += n.text;
    else if (n.type === "hardBreak") current += " ";
    else if ("content" in n && n.content) {
      for (const child of n.content) walk(child);
    }
    if (BLOCK_NODES.has(n.type) && current.trim()) {
      lines.push(current.trim());
      current = "";
    }
  };
  for (const n of doc.content) walk(n);
  if (current.trim()) lines.push(current.trim());
  return lines.join("\n");
}

/** H2 headings, used for an on-page table of contents and anchors. */
export function richTextHeadings(doc: RichDoc | null): { id: string; text: string }[] {
  if (!doc) return [];
  return doc.content
    .filter((n): n is Extract<RichNode, { type: "heading" }> => n.type === "heading" && n.attrs.level === 2)
    .map((n) => {
      const text = (n.content ?? []).map((c) => (c.type === "text" ? c.text : "")).join("");
      return { id: anchorId(text), text };
    });
}

export function anchorId(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .slice(0, 80) || "section"
  );
}

/** ~200 words per minute, at least one minute. */
export function readingMinutes(plain: string): number {
  const words = plain.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/* ---- Cleaning editor output ---- */

export interface CleanOptions {
  /** Heading levels kept; any other level becomes the smallest allowed one. */
  headings: ReadonlyArray<2 | 3 | 4>;
  /** Keep inline code marks. */
  code: boolean;
  /** Links to keep (others lose the link but keep their text). */
  isAllowedHref: (href: string) => boolean;
}

const CLEAN_BLOCKS = new Set(["paragraph", "bulletList", "orderedList", "listItem", "blockquote"]);

/**
 * Reduce editor output (Tiptap JSON) to what the site renders before
 * validating it. Anything else (pasted from elsewhere, or sent without the
 * editor) keeps its text and loses its formatting, so one stray mark doesn't
 * reject a whole document.
 */
export function cleanRichDoc(value: unknown, opts: CleanOptions): unknown {
  if (!value || typeof value !== "object" || !Array.isArray((value as { content?: unknown }).content)) return value;
  type Loose = { type?: unknown; text?: unknown; marks?: unknown; attrs?: { level?: unknown; href?: unknown }; content?: unknown };
  const levels = [...opts.headings].sort();
  const clean = (raw: unknown): RichNode[] => {
    const n = raw as Loose;
    if (!n || typeof n !== "object" || typeof n.type !== "string") return [];
    if (n.type === "text") {
      if (typeof n.text !== "string" || !n.text) return [];
      const marks = (Array.isArray(n.marks) ? (n.marks as Loose[]) : []).flatMap((m): RichMark[] => {
        if (m?.type === "bold" || m?.type === "italic") return [{ type: m.type }];
        if (m?.type === "code" && opts.code) return [{ type: "code" }];
        if (m?.type === "link" && typeof m.attrs?.href === "string" && opts.isAllowedHref(m.attrs.href)) {
          return [{ type: "link", attrs: { href: m.attrs.href } }];
        }
        return [];
      });
      return [marks.length ? { type: "text", text: n.text, marks } : { type: "text", text: n.text }];
    }
    const content = Array.isArray(n.content) ? n.content.flatMap(clean) : [];
    if (n.type === "heading") {
      // A level we don't render (an H1 pasted in, say) becomes the smallest allowed heading.
      const level = levels.find((l) => l === n.attrs?.level) ?? levels[levels.length - 1]!;
      return [{ type: "heading", attrs: { level }, content }];
    }
    if (n.type === "hardBreak" || n.type === "horizontalRule") return [{ type: n.type }];
    if (CLEAN_BLOCKS.has(n.type)) return [{ type: n.type as "paragraph", content }];
    // Unknown block: keep its words as a paragraph.
    const inline = content.filter((c) => c.type === "text" || c.type === "hardBreak");
    return inline.length ? [{ type: "paragraph", content: inline }] : [];
  };
  return { type: "doc", content: (value as { content: unknown[] }).content.flatMap(clean) };
}

/** Internal paths or https links: the rule richDocSchema applies. */
export const isAllowedRichHref = (href: string) => /^\/(?!\/)/.test(href) || /^https:\/\/[^\s]+$/.test(href);

/** Every link in a document (for internal-link counts and pre-screens). */
export function richTextLinks(doc: RichDoc | null): string[] {
  const out: string[] = [];
  const walk = (n: RichNode) => {
    if (n.type === "text") {
      for (const m of n.marks ?? []) if (m.type === "link") out.push(m.attrs.href);
    } else if ("content" in n && n.content) {
      n.content.forEach(walk);
    }
  };
  doc?.content.forEach(walk);
  return out;
}

/* ---- Builders used by the typed seed (content/seed) ---- */

type Inline = string | RichNode;
const inline = (parts: Inline[]): RichNode[] =>
  parts.map((p) => (typeof p === "string" ? { type: "text", text: p } : p));

export const rt = {
  doc: (...content: RichNode[]): RichDoc => ({ type: "doc", content }),
  h2: (text: string): RichNode => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] }),
  h3: (text: string): RichNode => ({ type: "heading", attrs: { level: 3 }, content: [{ type: "text", text }] }),
  p: (...parts: Inline[]): RichNode => ({ type: "paragraph", content: inline(parts) }),
  ul: (...items: Inline[][] | string[]): RichNode => ({
    type: "bulletList",
    content: items.map((item) => ({
      type: "listItem",
      content: [{ type: "paragraph", content: inline(Array.isArray(item) ? item : [item]) }],
    })),
  }),
  ol: (...items: string[]): RichNode => ({
    type: "orderedList",
    content: items.map((item) => ({ type: "listItem", content: [{ type: "paragraph", content: inline([item]) }] })),
  }),
  link: (text: string, href: string): RichNode => ({ type: "text", text, marks: [{ type: "link", attrs: { href } }] }),
  bold: (text: string): RichNode => ({ type: "text", text, marks: [{ type: "bold" }] }),
};
