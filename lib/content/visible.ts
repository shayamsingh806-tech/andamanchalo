/**
 * What is shown in this build. Development shows everything (placeholders as
 * chips); production hides values, rows, items and whole blocks that have no
 * verified content left, so a page never shows an empty "Entry fee:" row.
 */
import type { ContentBlock } from "./blocks";
import { hasTodo, isShown, showTodos } from "./todo";

export const shownItems = (items: readonly string[]) => items.filter(isShown);

export const shownRows = <T extends { value: string }>(rows: readonly T[]) => rows.filter((r) => isShown(r.value));

/** FAQs: production shows only answers with no placeholder at all (a half answer misleads). */
export const shownFaqs = <T extends { question: string; answer: string }>(faqs: readonly T[]) =>
  showTodos ? [...faqs] : faqs.filter((f) => !hasTodo(f.question) && !hasTodo(f.answer));

export function blockIsShown(block: ContentBlock): boolean {
  switch (block.type) {
    case "quick_answer":
      return isShown(block.data.text);
    case "key_facts":
      return shownRows(block.data.rows).length > 0;
    case "best_time":
      return block.data.months.length > 0 || isShown(block.data.summary) || (showTodos && Boolean(block.data.todo));
    case "how_to_reach":
    case "getting_around":
      return isShown(block.data.intro) || block.data.options.some((o) => isShown(o.text));
    case "where_to_stay":
      return isShown(block.data.intro) || block.data.tiers.some((t) => isShown(t.text) || isShown(t.areas));
    case "what_to_expect":
    case "tips":
    case "key_takeaways":
      return shownItems(block.data.items).length > 0;
    case "rich_text":
      return block.data.doc.content.length > 0;
    case "table":
      return block.data.rows.some((row) => row.slice(1).some(isShown));
    case "gallery":
      // Rendered once galleries are wired to the media library (Phase 6).
      return false;
    case "map":
      return true;
  }
}
