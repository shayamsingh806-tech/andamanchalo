import { z } from "zod";
import { richDocSchema, richTextToPlain, type RichDoc, type RichMark, type RichNode } from "@/lib/content/rich-text";
import { uploadedPhotoSchema } from "@/lib/reviews/schema";

/*
 * Traveller story input, shared by the editor and the server action. The
 * body is Tiptap JSON limited to what the site renders (lib/content/rich-text);
 * the database caps its stored size and repeats the other limits.
 */

export const STORY_LIMITS = {
  titleMin: 5,
  titleMax: 120,
  excerptMax: 300,
  bodyMinChars: 300,
  bodyMaxChars: 30_000,
  photos: 30,
  places: 10,
  pois: 20,
} as const;

const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.")
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Use a valid date.");

/** Links travellers may add: https URLs and paths on this site. */
export const isAllowedStoryHref = (href: string) => /^\/(?!\/)/.test(href) || /^https:\/\/[^\s]+$/.test(href);

const BLOCKS = new Set(["paragraph", "bulletList", "orderedList", "listItem", "blockquote", "horizontalRule", "hardBreak"]);

/**
 * Reduce editor output to what stories may contain before validating it:
 * bold, italic and allowed links; headings at levels 2-3; lists, quotes and
 * rules. Anything else (pasted from elsewhere, or sent without the editor)
 * keeps its text and loses its formatting, so one stray mark doesn't reject
 * a whole story.
 */
export function cleanStoryDoc(value: unknown): unknown {
  if (!value || typeof value !== "object" || !Array.isArray((value as { content?: unknown }).content)) return value;
  type Loose = { type?: unknown; text?: unknown; marks?: unknown; attrs?: { level?: unknown; href?: unknown }; content?: unknown };
  const clean = (raw: unknown): RichNode[] => {
    const n = raw as Loose;
    if (!n || typeof n !== "object" || typeof n.type !== "string") return [];
    if (n.type === "text") {
      if (typeof n.text !== "string" || !n.text) return [];
      const marks = (Array.isArray(n.marks) ? (n.marks as Loose[]) : []).flatMap((m): RichMark[] => {
        if (m?.type === "bold" || m?.type === "italic") return [{ type: m.type }];
        if (m?.type === "link" && typeof m.attrs?.href === "string" && isAllowedStoryHref(m.attrs.href)) {
          return [{ type: "link", attrs: { href: m.attrs.href } }];
        }
        return [];
      });
      return [marks.length ? { type: "text", text: n.text, marks } : { type: "text", text: n.text }];
    }
    const content = Array.isArray(n.content) ? n.content.flatMap(clean) : [];
    if (n.type === "heading") return [{ type: "heading", attrs: { level: n.attrs?.level === 2 ? 2 : 3 }, content }];
    if (n.type === "hardBreak" || n.type === "horizontalRule") return [{ type: n.type }];
    if (BLOCKS.has(n.type)) return [{ type: n.type as "paragraph", content }];
    // Unknown block: keep its words as a paragraph.
    const inline = content.filter((c) => c.type === "text" || c.type === "hardBreak");
    return inline.length ? [{ type: "paragraph", content: inline }] : [];
  };
  return { type: "doc", content: (value as { content: unknown[] }).content.flatMap(clean) };
}

/** Every link in a story body, so the pre-screen sees them too. */
export function storyLinks(doc: RichDoc): string[] {
  const out: string[] = [];
  const walk = (n: RichNode) => {
    if (n.type === "text") {
      for (const m of n.marks ?? []) if (m.type === "link") out.push(m.attrs.href);
    } else if ("content" in n && n.content) {
      n.content.forEach(walk);
    }
  };
  doc.content.forEach(walk);
  return out;
}

export const storyInputSchema = z
  .object({
    /** Set when editing one of your stories. */
    id: z.uuid().optional(),
    title: z
      .string()
      .trim()
      .min(STORY_LIMITS.titleMin, "Give your story a title (at least 5 characters).")
      .max(STORY_LIMITS.titleMax, `Keep the title under ${STORY_LIMITS.titleMax} characters.`),
    excerpt: z
      .string()
      .trim()
      .max(STORY_LIMITS.excerptMax, `Keep the summary under ${STORY_LIMITS.excerptMax} characters.`)
      .optional()
      .transform((v) => v || null),
    body: z.preprocess(cleanStoryDoc, richDocSchema).refine(
      (doc) => {
        const n = richTextToPlain(doc).length;
        return n >= STORY_LIMITS.bodyMinChars && n <= STORY_LIMITS.bodyMaxChars;
      },
      { message: `Write at least ${STORY_LIMITS.bodyMinChars} characters (and under ${STORY_LIMITS.bodyMaxChars.toLocaleString("en-IN")}).` },
    ),
    /** Cover: keep the current one (its media id), upload a new one, or none. */
    keepCoverId: z.uuid().nullable().optional(),
    newCover: uploadedPhotoSchema.nullable().optional(),
    keepPhotoIds: z.array(z.uuid()).max(STORY_LIMITS.photos).default([]),
    newPhotos: z.array(uploadedPhotoSchema).max(STORY_LIMITS.photos).default([]),
    destinationIds: z.array(z.uuid()).max(STORY_LIMITS.places, `Choose up to ${STORY_LIMITS.places} places.`).default([]),
    poiIds: z.array(z.uuid()).max(STORY_LIMITS.pois, `Choose up to ${STORY_LIMITS.pois} attractions or activities.`).default([]),
    tripStart: isoDay.nullable().optional().transform((v) => v ?? null),
    tripEnd: isoDay.nullable().optional().transform((v) => v ?? null),
    tripId: z.uuid().nullable().optional().transform((v) => v ?? null),
    turnstileToken: z.string().max(2048).nullable().optional(),
  })
  .strict()
  .refine((v) => v.keepPhotoIds.length + v.newPhotos.length <= STORY_LIMITS.photos, {
    message: `A story can have up to ${STORY_LIMITS.photos} photos.`,
    path: ["newPhotos"],
  })
  .refine((v) => !v.tripStart || !v.tripEnd || v.tripEnd >= v.tripStart, {
    message: "The trip can't end before it starts.",
    path: ["tripEnd"],
  });

export type StoryInput = z.input<typeof storyInputSchema>;
export type ParsedStoryInput = z.output<typeof storyInputSchema>;
