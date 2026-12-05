import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { parseBlocks, parseSources, type BlockRow, type ContentBlock, type Source } from "@/lib/content/blocks";
import { parseRichDoc, type RichDoc } from "@/lib/content/rich-text";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Enums, Json } from "@/lib/supabase/database.types";
import { getStaticSupabase } from "@/lib/supabase/static";
import { mediaUrl } from "./media";
import { CONTENT_INDEX_TAG, CONTENT_TAG, entityTag, PARTNERS_TAG } from "./tags";

/*
 * Full page data for one published entity, by id (ids come from the cached
 * content index). Each read is cached for days and tagged with the entity, so
 * publishing an edit revalidates exactly that page.
 */

export interface MediaRef {
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
  credit: string | null;
  isStock: boolean;
}

export interface AuthorRef {
  id: string;
  slug: string;
  name: string;
  jobTitle: string | null;
  credentials: string[];
  isTeam: boolean;
  sameAs: string[];
  photo: MediaRef | null;
}

export interface Faq {
  id: string;
  question: string;
  answer: string;
  verifiedAt: string | null;
}

export interface EditorialPage {
  id: string;
  summary: string | null;
  quickAnswer: string | null;
  body: RichDoc | null;
  blocks: ContentBlock[];
  faqs: Faq[];
  sources: Source[];
  author: AuthorRef | null;
  factChecker: AuthorRef | null;
  hero: MediaRef | null;
  og: MediaRef | null;
  seoTitle: string | null;
  seoDescription: string | null;
  canonicalPath: string | null;
  noindex: boolean;
  publishedAt: string | null;
  /** content_updated_at when editors set it, else the row's updated_at. */
  updatedAt: string;
}

/* ---- row mapping -------------------------------------------------------- */

interface MediaRow {
  bucket: string;
  path: string;
  alt_text: string;
  width: number | null;
  height: number | null;
  credit: string | null;
  is_stock: boolean;
}


function toMedia(row: MediaRow | null): MediaRef | null {
  if (!row || row.bucket === "ugc-pending") return null;
  return {
    url: mediaUrl(row.bucket, row.path),
    alt: row.alt_text,
    width: row.width,
    height: row.height,
    credit: row.credit,
    isStock: row.is_stock,
  };
}

interface AuthorRow {
  id: string;
  slug: string;
  name: string;
  job_title: string | null;
  credentials: string[];
  is_team: boolean;
  same_as: string[];
  photo: MediaRow | null;
}

const toAuthor = (row: AuthorRow | null): AuthorRef | null =>
  row && {
    id: row.id,
    slug: row.slug,
    name: row.name,
    jobTitle: row.job_title,
    credentials: row.credentials,
    isTeam: row.is_team,
    sameAs: row.same_as,
    photo: toMedia(row.photo),
  };

interface EditorialRow {
  id: string;
  summary: string | null;
  quick_answer: string | null;
  body: Json | null;
  sources: Json;
  seo_title: string | null;
  seo_description: string | null;
  canonical_path: string | null;
  noindex: boolean;
  published_at: string | null;
  updated_at: string;
  content_updated_at: string | null;
  content_blocks: BlockRow[];
  faqs: Array<{ id: string; question: string; answer: string; position: number; verified_at: string | null }>;
  author: AuthorRow | null;
  fact_checker: AuthorRow | null;
  hero: MediaRow | null;
  og: MediaRow | null;
}

/**
 * Gallery blocks store media ids; resolve them to public images in one query.
 * Images that are missing or not public are left out.
 */
async function withGalleryImages(supabase: SupabaseClient<Database>, page: EditorialPage): Promise<EditorialPage> {
  const ids = [...new Set(page.blocks.flatMap((b) => (b.type === "gallery" ? b.data.mediaIds : [])))];
  if (!ids.length) return page;
  const { data, error } = await supabase
    .from("media")
    .select("id, bucket, path, alt_text, width, height, caption, credit, visibility")
    .in("id", ids);
  if (error) fail("gallery images", error);
  const byId = new Map(
    data
      .filter((m) => m.visibility === "public" && m.bucket !== "ugc-pending")
      .map((m) => [
        m.id,
        { id: m.id, url: mediaUrl(m.bucket, m.path), alt: m.alt_text, width: m.width, height: m.height, caption: m.caption, credit: m.credit },
      ]),
  );
  return {
    ...page,
    blocks: page.blocks.map((b) =>
      b.type === "gallery" ? { ...b, images: b.data.mediaIds.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])) } : b,
    ),
  };
}

async function toEditorialPage(supabase: SupabaseClient<Database>, row: EditorialRow): Promise<EditorialPage> {
  return withGalleryImages(supabase, toEditorial(row));
}

function toEditorial(row: EditorialRow): EditorialPage {
  return {
    id: row.id,
    summary: row.summary,
    quickAnswer: row.quick_answer,
    body: parseRichDoc(row.body),
    blocks: parseBlocks(row.content_blocks),
    faqs: [...row.faqs]
      .sort((a, b) => a.position - b.position)
      .map((f) => ({ id: f.id, question: f.question, answer: f.answer, verifiedAt: f.verified_at })),
    sources: parseSources(row.sources),
    author: toAuthor(row.author),
    factChecker: toAuthor(row.fact_checker),
    hero: toMedia(row.hero),
    og: toMedia(row.og),
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
    canonicalPath: row.canonical_path,
    noindex: row.noindex,
    publishedAt: row.published_at,
    updatedAt: row.content_updated_at ?? row.updated_at,
  };
}

const MEDIA = "bucket, path, alt_text, width, height, credit, is_stock";
const AUTHOR = `id, slug, name, job_title, credentials, is_team, same_as, photo:media!authors_photo_media_id_fkey(${MEDIA})`;
const CHILDREN =
  "content_blocks(id, block_type, heading, data, verified_at, needs_verification, sources, position), faqs(id, question, answer, position, verified_at)";
const editorialSelect = (table: string) =>
  `id, summary, quick_answer, body, sources, seo_title, seo_description, canonical_path, noindex, published_at, updated_at, content_updated_at, ${CHILDREN}, author:authors!${table}_author_id_fkey(${AUTHOR}), fact_checker:authors!${table}_fact_checked_by_id_fkey(${AUTHOR}), hero:media!${table}_hero_media_id_fkey(${MEDIA}), og:media!${table}_og_media_id_fkey(${MEDIA})`;

function fail(what: string, error: { message: string }): never {
  throw new Error(`Could not load ${what}: ${error.message}`);
}

/* ---- destinations ------------------------------------------------------- */

export interface DestinationPage extends EditorialPage {
  kind: Enums<"destination_kind">;
  slug: string;
  name: string;
  displayName: string | null;
  altNames: string[];
  sameAs: string[];
  lat: number | null;
  lng: number | null;
}

export async function getDestinationPage(id: string): Promise<DestinationPage | null> {
  "use cache";
  cacheTag(CONTENT_TAG, entityTag("destination", id));
  cacheLife("days");
  return loadDestinationPage(getStaticSupabase(), id);
}

/** Uncached read of the same data, for the search indexer (fresh after a publish). */
export async function loadDestinationPage(supabase: SupabaseClient<Database> | null, id: string): Promise<DestinationPage | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("destinations")
    .select(`kind, slug, name, display_name, alt_names, same_as, lat, lng, ${editorialSelect("destinations")}`)
    .eq("id", id)
    .maybeSingle();
  if (error) fail(`destination ${id}`, error);
  if (!data) return null;
  const row = data as unknown as EditorialRow & {
    kind: Enums<"destination_kind">;
    slug: string;
    name: string;
    display_name: string | null;
    alt_names: string[];
    same_as: string[];
    lat: number | null;
    lng: number | null;
  };
  return {
    ...(await toEditorialPage(supabase, row)),
    kind: row.kind,
    slug: row.slug,
    name: row.name,
    displayName: row.display_name,
    altNames: row.alt_names,
    sameAs: row.same_as,
    lat: row.lat,
    lng: row.lng,
  };
}

/* ---- attractions and activities ---------------------------------------- */

export interface PoiPage extends EditorialPage {
  kind: Enums<"poi_kind">;
  category: Enums<"poi_category">;
  slug: string;
  name: string;
  displayName: string | null;
  altNames: string[];
  sameAs: string[];
  destinationId: string;
  area: string | null;
  lat: number | null;
  lng: number | null;
  bestTimeOfDay: Enums<"time_of_day">[];
  /** 1-12; empty when not set. */
  bestMonths: number[];
}

export async function getPoiPage(id: string): Promise<PoiPage | null> {
  "use cache";
  cacheTag(CONTENT_TAG, entityTag("poi", id));
  cacheLife("days");
  return loadPoiPage(getStaticSupabase(), id);
}

/** Uncached read of the same data, for the search indexer (fresh after a publish). */
export async function loadPoiPage(supabase: SupabaseClient<Database> | null, id: string): Promise<PoiPage | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("pois")
    .select(
      `kind, category, slug, name, display_name, alt_names, same_as, destination_id, area, lat, lng, best_time_of_day, best_months, ${editorialSelect("pois")}`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) fail(`poi ${id}`, error);
  if (!data) return null;
  const row = data as unknown as EditorialRow & {
    kind: Enums<"poi_kind">;
    category: Enums<"poi_category">;
    slug: string;
    name: string;
    display_name: string | null;
    alt_names: string[];
    same_as: string[];
    destination_id: string;
    area: string | null;
    lat: number | null;
    lng: number | null;
    best_time_of_day: Enums<"time_of_day">[];
    best_months: number[];
  };
  return {
    ...(await toEditorialPage(supabase, row)),
    kind: row.kind,
    category: row.category,
    slug: row.slug,
    name: row.name,
    displayName: row.display_name,
    altNames: row.alt_names,
    sameAs: row.same_as,
    destinationId: row.destination_id,
    area: row.area,
    lat: row.lat,
    lng: row.lng,
    bestTimeOfDay: row.best_time_of_day,
    bestMonths: row.best_months,
  };
}

/* ---- guides ------------------------------------------------------------- */

export interface GuidePage extends EditorialPage {
  slug: string;
  title: string;
  category: string;
  readingMinutes: number | null;
}

export async function getGuidePage(id: string): Promise<GuidePage | null> {
  "use cache";
  cacheTag(CONTENT_TAG, entityTag("guide", id));
  cacheLife("days");
  return loadGuidePage(getStaticSupabase(), id);
}

/** Uncached read of the same data, for the search indexer (fresh after a publish). */
export async function loadGuidePage(supabase: SupabaseClient<Database> | null, id: string): Promise<GuidePage | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("guides")
    .select(`slug, title, category, reading_minutes, ${editorialSelect("guides")}`)
    .eq("id", id)
    .maybeSingle();
  if (error) fail(`guide ${id}`, error);
  if (!data) return null;
  const row = data as unknown as EditorialRow & {
    slug: string;
    title: string;
    category: string;
    reading_minutes: number | null;
  };
  return { ...(await toEditorialPage(supabase, row)), slug: row.slug, title: row.title, category: row.category, readingMinutes: row.reading_minutes };
}

/* ---- itineraries -------------------------------------------------------- */

export interface ItineraryItem {
  id: string;
  day: number;
  slot: Enums<"day_slot">;
  position: number;
  poiId: string | null;
  customTitle: string | null;
  notes: string | null;
  startTime: string | null;
  durationMinutes: number | null;
  transfer: {
    mode: Enums<"transfer_mode">;
    fromId: string;
    toId: string;
    notes: string | null;
    durationMin: number | null;
    durationMax: number | null;
    verifiedAt: string | null;
  } | null;
}

export interface ItineraryPage extends EditorialPage {
  slug: string;
  title: string;
  days: number;
  regionId: string;
  travellerTypes: Enums<"traveller_type">[];
  budgetLevel: Enums<"budget_level"> | null;
  estCostMin: number | null;
  estCostMax: number | null;
  items: ItineraryItem[];
}

const SLOT_ORDER: Record<Enums<"day_slot">, number> = { morning: 0, afternoon: 1, evening: 2 };

export async function getItineraryPage(id: string): Promise<ItineraryPage | null> {
  "use cache";
  cacheTag(CONTENT_TAG, entityTag("itinerary", id));
  cacheLife("days");
  return loadItineraryPage(getStaticSupabase(), id);
}

/** Uncached read of the same data, for the search indexer (fresh after a publish). */
export async function loadItineraryPage(supabase: SupabaseClient<Database> | null, id: string): Promise<ItineraryPage | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("itinerary_templates")
    .select(
      `slug, title, days, region_id, traveller_types, budget_level, est_cost_min_inr, est_cost_max_inr, ${editorialSelect("itinerary_templates")}, itinerary_template_items(id, day, slot, position, poi_id, custom_title, notes, start_time, duration_minutes, transfer_routes(mode, from_destination_id, to_destination_id, notes, duration_min_minutes, duration_max_minutes, verified_at))`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) fail(`itinerary ${id}`, error);
  if (!data) return null;
  type ItemRow = {
    id: string;
    day: number;
    slot: Enums<"day_slot">;
    position: number;
    poi_id: string | null;
    custom_title: string | null;
    notes: string | null;
    start_time: string | null;
    duration_minutes: number | null;
    transfer_routes: {
      mode: Enums<"transfer_mode">;
      from_destination_id: string;
      to_destination_id: string;
      notes: string | null;
      duration_min_minutes: number | null;
      duration_max_minutes: number | null;
      verified_at: string | null;
    } | null;
  };
  const row = data as unknown as EditorialRow & {
    slug: string;
    title: string;
    days: number;
    region_id: string;
    traveller_types: Enums<"traveller_type">[];
    budget_level: Enums<"budget_level"> | null;
    est_cost_min_inr: number | null;
    est_cost_max_inr: number | null;
    itinerary_template_items: ItemRow[];
  };
  const items = [...row.itinerary_template_items]
    .sort((a, b) => a.day - b.day || SLOT_ORDER[a.slot] - SLOT_ORDER[b.slot] || a.position - b.position)
    .map(
      (i): ItineraryItem => ({
        id: i.id,
        day: i.day,
        slot: i.slot,
        position: i.position,
        poiId: i.poi_id,
        customTitle: i.custom_title,
        notes: i.notes,
        startTime: i.start_time,
        durationMinutes: i.duration_minutes,
        transfer: i.transfer_routes && {
          mode: i.transfer_routes.mode,
          fromId: i.transfer_routes.from_destination_id,
          toId: i.transfer_routes.to_destination_id,
          notes: i.transfer_routes.notes,
          durationMin: i.transfer_routes.duration_min_minutes,
          durationMax: i.transfer_routes.duration_max_minutes,
          verifiedAt: i.transfer_routes.verified_at,
        },
      }),
    );
  return {
    ...(await toEditorialPage(supabase, row)),
    slug: row.slug,
    title: row.title,
    days: row.days,
    regionId: row.region_id,
    travellerTypes: row.traveller_types,
    budgetLevel: row.budget_level,
    estCostMin: row.est_cost_min_inr,
    estCostMax: row.est_cost_max_inr,
    items,
  };
}

/* ---- transfers (place pages: how to reach) ------------------------------ */

export interface TransferRoute {
  id: string;
  mode: Enums<"transfer_mode">;
  fromId: string;
  toId: string;
  operatorNames: string[];
  durationMin: number | null;
  durationMax: number | null;
  priceMin: number | null;
  priceMax: number | null;
  notes: string | null;
  verifiedAt: string | null;
}

/** Published transfer routes from or to a place. */
export async function getTransfersFor(placeId: string): Promise<TransferRoute[]> {
  "use cache";
  cacheTag(CONTENT_TAG, entityTag("destination", placeId));
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("transfer_routes")
    .select(
      "id, mode, from_destination_id, to_destination_id, operator_names, duration_min_minutes, duration_max_minutes, price_min_inr, price_max_inr, notes, verified_at",
    )
    .or(`from_destination_id.eq.${placeId},to_destination_id.eq.${placeId}`)
    .order("mode");
  if (error) fail(`transfers for ${placeId}`, error);
  return data.map((t) => ({
    id: t.id,
    mode: t.mode,
    fromId: t.from_destination_id,
    toId: t.to_destination_id,
    operatorNames: t.operator_names,
    durationMin: t.duration_min_minutes,
    durationMax: t.duration_max_minutes,
    priceMin: t.price_min_inr,
    priceMax: t.price_max_inr,
    notes: t.notes,
    verifiedAt: t.verified_at,
  }));
}

/* ---- authors ------------------------------------------------------------ */

export interface AuthorPage extends AuthorRef {
  bio: RichDoc | null;
  location: string | null;
  updatedAt: string;
  /** Published pages with this byline (ids; resolve through the content index). */
  bylines: { destinations: string[]; pois: string[]; guides: string[]; itineraries: string[] };
}

export async function getAuthorPage(id: string): Promise<AuthorPage | null> {
  "use cache";
  cacheTag(CONTENT_TAG, entityTag("author", id));
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return null;
  const [author, d, p, g, i] = await Promise.all([
    supabase.from("authors").select(`${AUTHOR}, bio, location, updated_at`).eq("id", id).maybeSingle(),
    supabase.from("destinations").select("id").eq("author_id", id),
    supabase.from("pois").select("id").eq("author_id", id),
    supabase.from("guides").select("id").eq("author_id", id),
    supabase.from("itinerary_templates").select("id").eq("author_id", id),
  ]);
  for (const r of [author, d, p, g, i]) if (r.error) fail(`author ${id}`, r.error);
  if (!author.data) return null;
  const row = author.data as unknown as AuthorRow & { bio: Json | null; location: string | null; updated_at: string };
  return {
    ...toAuthor(row)!,
    bio: parseRichDoc(row.bio),
    location: row.location,
    updatedAt: row.updated_at,
    bylines: {
      destinations: (d.data ?? []).map((x) => x.id),
      pois: (p.data ?? []).map((x) => x.id),
      guides: (g.data ?? []).map((x) => x.id),
      itineraries: (i.data ?? []).map((x) => x.id),
    },
  };
}

/* ---- ratings (from our own moderated reviews) --------------------------- */

export interface RatingSummary {
  count: number;
  verifiedCount: number;
  average: number | null;
  distribution: [number, number, number, number, number];
  recommendPct: number | null;
  /** Average of each aspect rated by at least one reviewer, e.g. { value: 4.2 }. */
  aspects: Partial<Record<"value" | "experience" | "safety" | "staff" | "cleanliness", number>>;
  bestMonth: number | null;
  bestMonthReviews: number | null;
}

function aspectAverages(value: unknown): RatingSummary["aspects"] {
  const out: RatingSummary["aspects"] = {};
  if (!value || typeof value !== "object") return out;
  for (const key of ["value", "experience", "safety", "staff", "cleanliness"] as const) {
    const n = Number((value as Record<string, unknown>)[key]);
    if (Number.isFinite(n) && n >= 1 && n <= 5) out[key] = n;
  }
  return out;
}

/** Aggregate for a destination or POI (id) or for Andaman Chalo itself ("company"), or null with no reviews yet. */
export async function getRatingSummary(type: "destination" | "poi" | "company", id: string): Promise<RatingSummary | null> {
  "use cache";
  cacheTag(CONTENT_TAG, entityTag("ratings", id));
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("rating_aggregates")
    .select("review_count, verified_count, rating_avg, dist_1, dist_2, dist_3, dist_4, dist_5, recommend_pct, aspect_avgs, best_month, best_month_n")
    .eq("target_key", type === "company" ? "company" : `${type}:${id}`)
    .maybeSingle();
  if (error) fail(`ratings ${type}:${id}`, error);
  if (!data || data.review_count === 0) return null;
  return {
    count: data.review_count,
    verifiedCount: data.verified_count,
    average: data.rating_avg,
    distribution: [data.dist_1, data.dist_2, data.dist_3, data.dist_4, data.dist_5],
    recommendPct: data.recommend_pct,
    aspects: aspectAverages(data.aspect_avgs),
    bestMonth: data.best_month,
    bestMonthReviews: data.best_month_n,
  };
}

/* ---- trust pages: team, licences and partners ---------------------------- */

/** Active bylines for /about, people first, then team bylines, by name. */
export async function getTeam(): Promise<AuthorRef[]> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase.from("authors").select(AUTHOR).eq("is_active", true).order("is_team").order("name");
  if (error) fail("team", error);
  return (data as unknown as AuthorRow[]).map((r) => toAuthor(r)!);
}

export type PartnerKind = "licence" | "association" | "partner" | "award";

export interface Partner {
  id: string;
  kind: PartnerKind;
  name: string;
  registrationNo: string | null;
  url: string | null;
  logo: MediaRef | null;
}

/** Active licences, registrations, associations, partners and awards, in the admin's order. */
export async function getPartners(): Promise<Partner[]> {
  "use cache";
  cacheTag(PARTNERS_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("partners")
    .select(`id, kind, name, registration_no, url, logo:media!partners_logo_media_id_fkey(${MEDIA})`)
    .eq("is_active", true)
    .order("position")
    .order("name");
  if (error) fail("partners", error);
  return data.map((r) => ({
    id: r.id,
    kind: r.kind as PartnerKind,
    name: r.name,
    registrationNo: r.registration_no,
    url: r.url,
    logo: toMedia(r.logo as MediaRow | null),
  }));
}
