/**
 * Typed editorial seed data. Rules (see PROMPT.md, "Never invent facts"):
 * - Names and structure only. No prices, timings, schedules, fees, permits,
 *   distances, coordinates or phone numbers. Leave those fields out; the
 *   CONTENT_TODO.md list tracks what an editor must verify and fill in.
 * - Everything is seeded as `draft` so nothing goes live unreviewed.
 */
export type DestinationKind = "country" | "region" | "place";

export interface DestinationSeed {
  kind: DestinationKind;
  slug: string;
  name: string;
  /** Shown in headings when the place has a well-known second name. */
  displayName?: string;
  altNames?: string[];
  /** ISO 3166 code (countries) or ISO 3166-2 subdivision code (regions). */
  isoCode?: string;
  sortOrder?: number;
  children?: DestinationSeed[];
}
