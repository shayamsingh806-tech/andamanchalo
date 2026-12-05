/**
 * Fact blocks (content_blocks.data) are JSONB in the database and validated
 * here, per block_type, before rendering. An invalid block is logged and
 * skipped rather than breaking the page.
 *
 * Any string may carry a "TODO-VERIFY:" placeholder (see ./todo.ts); the
 * renderers decide how placeholders appear.
 */
import { z } from "zod";
import type { Enums } from "@/lib/supabase/database.types";
import { richDocSchema } from "./rich-text";

export type BlockType = Enums<"block_type">;

const text = z.string().trim().min(1).max(2000);
const short = z.string().trim().min(1).max(300);
const items = z.array(text).min(1).max(20);

export const factRowSchema = z.object({
  label: z.string().trim().min(1).max(80),
  value: short,
  note: short.optional(),
});

const month = z.number().int().min(1).max(12);
export const VERDICTS = ["great", "good", "mixed", "avoid"] as const;

const travelMode = z.enum(["flight", "ferry", "road", "boat", "walk", "other"]);

export const blockDataSchemas = {
  quick_answer: z.object({ text }),
  key_facts: z.object({ rows: z.array(factRowSchema).min(1).max(20) }),
  best_time: z.object({
    summary: text.optional(),
    /** Empty until month-by-month data is verified; `todo` explains what is missing. */
    months: z
      .array(
        z.object({
          month,
          weather: short,
          crowds: short,
          sea: short,
          verdict: z.enum(VERDICTS).optional(),
        }),
      )
      .max(12),
    todo: short.optional(),
  }),
  how_to_reach: z.object({
    intro: text.optional(),
    options: z.array(z.object({ mode: travelMode, title: short, text })).max(10),
  }),
  getting_around: z.object({
    intro: text.optional(),
    options: z.array(z.object({ mode: travelMode, title: short, text })).max(10),
  }),
  where_to_stay: z.object({
    intro: text.optional(),
    tiers: z
      .array(z.object({ level: z.enum(["budget", "mid", "luxury"]), areas: short, text }))
      .max(3),
  }),
  what_to_expect: z.object({ items }),
  tips: z.object({ items }),
  key_takeaways: z.object({ items: z.array(text).min(1).max(8) }),
  rich_text: z.object({ doc: richDocSchema }),
  table: z.object({
    caption: short.optional(),
    columns: z.array(short).min(1).max(8),
    rows: z.array(z.array(short).min(1).max(8)).min(1).max(50),
  }),
  gallery: z.object({ mediaIds: z.array(z.uuid()).min(1).max(30) }),
  map: z.object({}),
} satisfies Record<BlockType, z.ZodType>;

export type BlockData<T extends BlockType> = z.infer<(typeof blockDataSchemas)[T]>;

/** An image of a gallery block, resolved from the media library by the page loader. */
export interface BlockImage {
  id: string;
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
  caption: string | null;
  credit: string | null;
}

export interface BlockMeta {
  id: string;
  heading: string | null;
  verifiedAt: string | null;
  needsVerification: boolean;
  sources: Source[];
  /** Gallery blocks only: their public images, in order. */
  images?: BlockImage[];
}

export type ContentBlock = {
  [T in BlockType]: BlockMeta & { type: T; data: BlockData<T> };
}[BlockType];

export const sourceSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: z.url().refine((u) => u.startsWith("https://"), "Sources must be https URLs"),
  publisher: z.string().trim().max(120).optional(),
  accessed: z.iso.date().optional(),
});
export type Source = z.infer<typeof sourceSchema>;

/** Parse a sources jsonb array, keeping only valid entries. */
export function parseSources(value: unknown): Source[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((s) => {
    const r = sourceSchema.safeParse(s);
    return r.success ? [r.data] : [];
  });
}

export interface BlockRow {
  id: string;
  block_type: BlockType;
  heading: string | null;
  data: unknown;
  verified_at: string | null;
  needs_verification: boolean;
  sources: unknown;
  position: number;
}

/** Validate rows from content_blocks, sorted by position. Invalid rows are skipped. */
export function parseBlocks(rows: readonly BlockRow[]): ContentBlock[] {
  return [...rows]
    .sort((a, b) => a.position - b.position)
    .flatMap((row) => {
      const result = blockDataSchemas[row.block_type].safeParse(row.data);
      if (!result.success) {
        console.error(`Skipping invalid ${row.block_type} block ${row.id}`, result.error.issues.slice(0, 3));
        return [];
      }
      return [
        {
          id: row.id,
          type: row.block_type,
          data: result.data,
          heading: row.heading,
          verifiedAt: row.verified_at,
          needsVerification: row.needs_verification,
          sources: parseSources(row.sources),
        } as ContentBlock,
      ];
    });
}

/** First block of a type, typed. */
export function findBlock<T extends BlockType>(
  blocks: readonly ContentBlock[],
  type: T,
): Extract<ContentBlock, { type: T }> | undefined {
  return blocks.find((b): b is Extract<ContentBlock, { type: T }> => b.type === type);
}
