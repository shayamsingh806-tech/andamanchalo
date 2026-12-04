/**
 * Typed editorial seed data. Rules (see PROMPT.md, "Never invent facts"):
 * - No prices, timings, schedules, fees, permits, distances, coordinates or
 *   phone numbers. Where a page needs one, the value is a
 *   "TODO-VERIFY: <what is missing>" placeholder (lib/content/todo.ts), and
 *   `npm run content:todo` lists them all in CONTENT_TODO.md.
 * - Descriptions are cautious drafts for an editor to check and rewrite.
 * - Everything is seeded as `draft`, so nothing goes live unreviewed.
 *   `npm run db:seed -- --publish` publishes the seed on dev/preview projects.
 */
import type { BlockData, BlockType, Source } from "@/lib/content/blocks";
import type { RichDoc } from "@/lib/content/rich-text";
import type { Enums } from "@/lib/supabase/database.types";

export type DestinationKind = Enums<"destination_kind">;

/** One fact block; `heading` should be a question travellers ask (AEO). */
export type BlockSeed = {
  [T in BlockType]: { type: T; heading?: string; data: BlockData<T>; sources?: Source[] };
}[BlockType];

export interface FaqSeed {
  question: string;
  /** 2–4 sentences. Unverified specifics are TODO-VERIFY placeholders. */
  answer: string;
}

/** Fields shared by every editorial entity. */
interface EditorialSeed {
  slug: string;
  summary?: string;
  /** 40–60 word direct answer shown at the top of the page (AEO). */
  quickAnswer?: string;
  body?: RichDoc;
  /** Interest tag slugs from supabase/seed.sql. */
  tags?: string[];
  blocks?: BlockSeed[];
  faqs?: FaqSeed[];
  sources?: Source[];
}

export interface DestinationSeed extends EditorialSeed {
  kind: DestinationKind;
  name: string;
  /** Shown in headings when the place has a well-known second name. */
  displayName?: string;
  altNames?: string[];
  /** ISO 3166 code (countries) or ISO 3166-2 subdivision code (regions). */
  isoCode?: string;
  sortOrder?: number;
  children?: DestinationSeed[];
}

export interface PoiSeed extends EditorialSeed {
  kind: Enums<"poi_kind">;
  category: Enums<"poi_category">;
  /** Slug of the place (destination of kind 'place') it belongs to. */
  place: string;
  name: string;
  displayName?: string;
  altNames?: string[];
  area?: string;
  bestTimeOfDay?: Enums<"time_of_day">[];
  requiresSwimming?: boolean;
}

export interface TransferRouteSeed {
  /** Place slugs. */
  from: string;
  to: string;
  mode: Enums<"transfer_mode">;
  notes: string;
}

export interface GuideSeed extends EditorialSeed {
  title: string;
  category: string;
  /** Slug of the place or region the guide is mainly about. */
  primaryDestination?: string;
  destinations?: string[];
}

export interface ItineraryItemSeed {
  day: number;
  slot: Enums<"day_slot">;
  /** Attraction slug, or "place/activity" for an activity. */
  poi?: string;
  /** "from>to" place slugs of a transfer route, optionally "from>to:mode" (default: first mode). */
  transfer?: string;
  title?: string;
  notes?: string;
}

export interface ItineraryTemplateSeed extends EditorialSeed {
  title: string;
  /** Region slug. */
  region: string;
  days: number;
  travellerTypes: Enums<"traveller_type">[];
  budgetLevel?: Enums<"budget_level">;
  items: ItineraryItemSeed[];
}

export interface AuthorSeed {
  slug: string;
  name: string;
  /** A team byline (rendered as an Organization in JSON-LD), not a person. */
  isTeam?: boolean;
  jobTitle?: string;
  credentials: string[];
  bio?: RichDoc;
  location?: string;
}

export interface ContentSeed {
  authors: AuthorSeed[];
  /** Author slug used as byline for seeded content. */
  defaultAuthor: string;
  destinations: DestinationSeed;
  pois: PoiSeed[];
  transfers: TransferRouteSeed[];
  guides: GuideSeed[];
  itineraries: ItineraryTemplateSeed[];
}
