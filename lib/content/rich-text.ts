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
