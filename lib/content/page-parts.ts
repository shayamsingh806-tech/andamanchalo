/**
 * Small pure helpers shared by the content page templates.
 */
import type { BlockType, ContentBlock, Source } from "./blocks";

/** Page-level sources plus every block's sources (SourcesList de-duplicates). */
export const allSources = (page: { sources: Source[]; blocks: ContentBlock[] }): Source[] => [
  ...page.sources,
  ...page.blocks.flatMap((b) => b.sources),
];

/** Blocks a template has not placed explicitly, in editor order. */
export const otherBlocks = (blocks: readonly ContentBlock[], placed: readonly BlockType[]): ContentBlock[] =>
  blocks.filter((b) => !placed.includes(b.type));

/**
 * Block types no template renders as a section: the quick answer sits at the
 * top of every page, and the map is drawn from the page's coordinates.
 */
export const NEVER_SECTION: readonly BlockType[] = ["quick_answer", "map"];
