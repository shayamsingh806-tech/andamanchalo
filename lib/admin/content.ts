import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { parseSources, type BlockType } from "@/lib/content/blocks";
import { loadContentIndex } from "@/lib/data/content-index";
import type { ContentIndex } from "@/lib/data/index-types";
import { mediaUrl } from "@/lib/data/media";
import { routes } from "@/lib/routes";
import type { Database, Enums, Json } from "@/lib/supabase/database.types";
import { getServerSupabase } from "@/lib/supabase/server";
import { CONTENT_TYPE_INFO, type ContentType } from "./entities";
import type { AdminItineraryItem, AdminMedia, EditorData, EditorOptions } from "./types";

export type { AdminBlock, AdminFaq, AdminItineraryItem, AdminMedia, EditorData, EditorOptions, Option } from "./types";

/*
 * Reads for the admin panel, always with the signed-in editor's own client:
 * row-level security shows editors drafts as well as published pages, and
 * shows nothing to anyone else.
 */

export type Supa = SupabaseClient<Database>;
type Status = Enums<"content_status">;

export async function editorClient(): Promise<Supa> {
  const supabase = await getServerSupabase();
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
}

/** Every page (drafts included) with its public URL, once per request. */
export const getAdminIndex = cache(async (): Promise<ContentIndex> => loadContentIndex(await editorClient()));

/** The public path a page has (or will have once published), or null. */
export function publicPath(index: ContentIndex, type: ContentType, id: string, slug?: string): string | null {
  switch (CONTENT_TYPE_INFO[type].table) {
    case "destinations": {
      const d = index.destinations.find((x) => x.id === id);
      return d ? (d.kind === "country" ? null : d.url) : null;
    }
    case "pois":
      return index.pois.find((x) => x.id === id)?.url ?? null;
    case "guides":
      return index.guides.find((x) => x.id === id)?.url ?? null;
    case "itinerary_templates":
      return index.itineraries.find((x) => x.id === id)?.url ?? null;
    case "authors":
      return slug ? routes.author(slug) : null;
  }
}

/* ---- lists --------------------------------------------------------------- */

export interface ContentListRow {
  id: string;
  name: string;
  slug: string;
  status: Status | "active" | "inactive";
  updatedAt: string;
  /** Parent place/region, guide category, days... */
  context: string | null;
  path: string | null;
  noindex: boolean;
}

export interface ListFilters {
  q?: string;
  status?: string;
}

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export async function listContent(supabase: Supa, type: ContentType, filters: ListFilters): Promise<ContentListRow[]> {
  const info = CONTENT_TYPE_INFO[type];
  const index = await getAdminIndex();
  const q = filters.q?.trim().slice(0, 100);
  const status = ["draft", "in_review", "published", "archived"].includes(filters.status ?? "") ? (filters.status as Status) : null;
  const names = new Map(index.destinations.map((d) => [d.id, d.name]));

  if (info.table === "destinations") {
    let query = supabase
      .from("destinations")
      .select("id, name, slug, status, updated_at, parent_id, noindex")
      .eq("kind", info.kind as Enums<"destination_kind">)
      .order("sort_order")
      .order("name");
    if (q) query = query.ilike("name", like(q));
    if (status) query = query.eq("status", status);
    const { data, error } = await query.limit(500);
    if (error) throw new Error(error.message);
    return data.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      status: r.status,
      updatedAt: r.updated_at,
      context: r.parent_id ? (names.get(r.parent_id) ?? null) : null,
      path: publicPath(index, type, r.id),
      noindex: r.noindex,
    }));
  }
  if (info.table === "pois") {
    let query = supabase
      .from("pois")
      .select("id, name, slug, status, updated_at, destination_id, category, noindex")
      .eq("kind", info.kind as Enums<"poi_kind">)
      .order("name");
    if (q) query = query.ilike("name", like(q));
    if (status) query = query.eq("status", status);
    const { data, error } = await query.limit(500);
    if (error) throw new Error(error.message);
    return data.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      status: r.status,
      updatedAt: r.updated_at,
      context: `${names.get(r.destination_id) ?? "?"} · ${r.category.replace(/_/g, " ")}`,
      path: publicPath(index, type, r.id),
      noindex: r.noindex,
    }));
  }
  if (info.table === "guides") {
    let query = supabase.from("guides").select("id, title, slug, status, updated_at, category, noindex").order("title");
    if (q) query = query.ilike("title", like(q));
    if (status) query = query.eq("status", status);
    const { data, error } = await query.limit(500);
    if (error) throw new Error(error.message);
    return data.map((r) => ({
      id: r.id,
      name: r.title,
      slug: r.slug,
      status: r.status,
      updatedAt: r.updated_at,
      context: r.category,
      path: publicPath(index, type, r.id),
      noindex: r.noindex,
    }));
  }
  if (info.table === "itinerary_templates") {
    let query = supabase
      .from("itinerary_templates")
      .select("id, title, slug, status, updated_at, days, region_id, noindex")
      .order("days")
      .order("title");
    if (q) query = query.ilike("title", like(q));
    if (status) query = query.eq("status", status);
    const { data, error } = await query.limit(500);
    if (error) throw new Error(error.message);
    return data.map((r) => ({
      id: r.id,
      name: r.title,
      slug: r.slug,
      status: r.status,
      updatedAt: r.updated_at,
      context: `${r.days} ${r.days === 1 ? "day" : "days"} · ${names.get(r.region_id) ?? "?"}`,
      path: publicPath(index, type, r.id),
      noindex: r.noindex,
    }));
  }
  let query = supabase.from("authors").select("id, name, slug, is_active, is_team, job_title, updated_at").order("name");
  if (q) query = query.ilike("name", like(q));
  if (status === "published") query = query.eq("is_active", true);
  if (status === "archived") query = query.eq("is_active", false);
  const { data, error } = await query.limit(500);
  if (error) throw new Error(error.message);
  return data.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    status: r.is_active ? "active" : "inactive",
    updatedAt: r.updated_at,
    context: r.is_team ? "Team byline" : r.job_title,
    path: r.is_active ? routes.author(r.slug) : null,
    noindex: false,
  }));
}

/* ---- one page, for the editor --------------------------------------------- */


const MEDIA_COLS = "id, bucket, path, alt_text, caption, credit, credit_url, license, is_stock, width, height";

interface MediaRow {
  id: string;
  bucket: string;
  path: string;
  alt_text: string;
  caption: string | null;
  credit: string | null;
  credit_url: string | null;
  license: string | null;
  is_stock: boolean;
  width: number | null;
  height: number | null;
}

export const toAdminMedia = (m: MediaRow | null): AdminMedia | null =>
  m && {
    id: m.id,
    url: mediaUrl(m.bucket, m.path),
    alt: m.alt_text,
    caption: m.caption,
    credit: m.credit,
    creditUrl: m.credit_url,
    license: m.license,
    isStock: m.is_stock,
    width: m.width,
    height: m.height,
  };





const BLOCK_COLS = "id, block_type, heading, data, position, verified_at, needs_verification, sources";
const FAQ_COLS = "id, question, answer, position, verified_at, needs_verification";

type ChildRows = {
  content_blocks: Array<{
    id: string;
    block_type: BlockType;
    heading: string | null;
    data: Json;
    position: number;
    verified_at: string | null;
    needs_verification: boolean;
    sources: Json;
  }>;
  faqs: Array<{ id: string; question: string; answer: string; position: number; verified_at: string | null; needs_verification: boolean }>;
};

function children(row: ChildRows) {
  return {
    blocks: [...row.content_blocks]
      .sort((a, b) => a.position - b.position)
      .map((b) => ({
        id: b.id,
        type: b.block_type,
        heading: b.heading,
        data: b.data,
        position: b.position,
        verifiedAt: b.verified_at,
        needsVerification: b.needs_verification,
        sources: parseSources(b.sources),
      })),
    faqs: [...row.faqs]
      .sort((a, b) => a.position - b.position)
      .map((f) => ({
        id: f.id,
        question: f.question,
        answer: f.answer,
        position: f.position,
        verifiedAt: f.verified_at,
        needsVerification: f.needs_verification,
      })),
  };
}

type RawEditorRow = Record<string, unknown> &
  ChildRows & {
    hero: MediaRow | null;
    og: MediaRow | null;
    destination_tags?: Array<{ tag_id: string }>;
    poi_tags?: Array<{ tag_id: string }>;
    guide_tags?: Array<{ tag_id: string }>;
    guide_destinations?: Array<{ destination_id: string }>;
    itinerary_template_tags?: Array<{ tag_id: string }>;
    itinerary_template_items?: AdminItineraryItem[];
  };

const CHILD_SELECT = `content_blocks(${BLOCK_COLS}), faqs(${FAQ_COLS})`;

export async function loadEditor(supabase: Supa, type: ContentType, id: string): Promise<EditorData | null> {
  const info = CONTENT_TYPE_INFO[type];
  const index = await getAdminIndex();

  if (info.table === "authors") {
    const { data, error } = await supabase
      .from("authors")
      .select(`*, photo:media!authors_photo_media_id_fkey(${MEDIA_COLS})`)
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const { photo, ...row } = data;
    return {
      type,
      id,
      name: data.name,
      slug: data.slug,
      status: data.is_active ? "published" : "archived",
      publishedAt: null,
      updatedAt: data.updated_at,
      contentUpdatedAt: null,
      row,
      body: data.bio,
      sources: [],
      blocks: [],
      faqs: [],
      hero: toAdminMedia(photo),
      og: null,
      blockMedia: {},
      tagIds: [],
      destinationIds: [],
      items: [],
      path: data.is_active ? routes.author(data.slug) : null,
    };
  }

  const hero = `hero:media!${info.table}_hero_media_id_fkey(${MEDIA_COLS}), og:media!${info.table}_og_media_id_fkey(${MEDIA_COLS})`;
  // Select strings built at runtime aren't parsed by the client's types; the
  // shape is described by RawEditorRow instead.
  const extra = {
    destinations: "destination_tags(tag_id)",
    pois: "poi_tags(tag_id)",
    guides: "guide_tags(tag_id), guide_destinations(destination_id)",
    itinerary_templates:
      "itinerary_template_tags(tag_id), itinerary_template_items(day, slot, position, poi_id, transfer_route_id, custom_title, notes, start_time, duration_minutes)",
  }[info.table];
  let query = supabase.from(info.table).select(`*, ${CHILD_SELECT}, ${hero}, ${extra}` as "*").eq("id", id);
  if (info.kind) query = query.eq("kind" as "id", info.kind);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  const raw = data as unknown as RawEditorRow | null;
  if (!raw) return null;

  const tagIds = (raw.destination_tags ?? raw.poi_tags ?? raw.guide_tags ?? raw.itinerary_template_tags ?? []).map((t) => t.tag_id);
  const destinationIds = (raw.guide_destinations ?? []).map((d) => d.destination_id);
  const items = [...(raw.itinerary_template_items ?? [])].sort(
    (a, b) => a.day - b.day || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot) || a.position - b.position,
  );
  const kids = children(raw);
  const {
    content_blocks: _b,
    faqs: _f,
    hero: heroRow,
    og: ogRow,
    destination_tags: _dt,
    poi_tags: _pt,
    guide_tags: _gt,
    guide_destinations: _gd,
    itinerary_template_tags: _it,
    itinerary_template_items: _ii,
    ...row
  } = raw;
  void [_b, _f, _dt, _pt, _gt, _gd, _it, _ii];

  // Thumbnails for images chosen in gallery blocks.
  const galleryIds = [
    ...new Set(
      kids.blocks.flatMap((b) => {
        const ids = b.type === "gallery" ? (b.data as { mediaIds?: unknown }).mediaIds : null;
        return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
      }),
    ),
  ];
  const blockMedia: Record<string, AdminMedia> = {};
  if (galleryIds.length) {
    const { data: media } = await supabase.from("media").select(MEDIA_COLS).in("id", galleryIds);
    for (const m of media ?? []) blockMedia[m.id] = toAdminMedia(m)!;
  }

  return {
    type,
    id,
    name: String(row[info.nameColumn]),
    slug: String(row.slug),
    status: row.status as Status,
    publishedAt: (row.published_at as string | null) ?? null,
    updatedAt: row.updated_at as string,
    contentUpdatedAt: (row.content_updated_at as string | null) ?? null,
    row,
    body: (row.body as Json | null) ?? null,
    sources: parseSources(row.sources),
    ...kids,
    hero: toAdminMedia(heroRow),
    og: toAdminMedia(ogRow),
    blockMedia,
    tagIds,
    destinationIds,
    items,
    path: publicPath(index, type, id),
  };
}

export const SLOTS: readonly Enums<"day_slot">[] = ["morning", "afternoon", "evening"];

/* ---- options for selects ------------------------------------------------- */



export async function loadOptions(supabase: Supa): Promise<EditorOptions> {
  const [authors, dests, tags, pois, transfers] = await Promise.all([
    supabase.from("authors").select("id, name, is_active").order("name"),
    supabase.from("destinations").select("id, name, kind, status").order("name"),
    supabase.from("tags").select("id, name, kind").order("kind").order("name"),
    supabase.from("pois").select("id, name, kind, destination_id").order("name"),
    supabase
      .from("transfer_routes")
      .select("id, mode, from:destinations!transfer_routes_from_destination_id_fkey(name), to:destinations!transfer_routes_to_destination_id_fkey(name)"),
  ]);
  for (const r of [authors, dests, tags, pois, transfers]) if (r.error) throw new Error(r.error.message);
  const d = dests.data ?? [];
  const placeName = new Map(d.map((x) => [x.id, x.name]));
  const of = (kind: string) =>
    d.filter((x) => x.kind === kind).map((x) => ({ value: x.id, label: x.status === "published" ? x.name : `${x.name} (${x.status})` }));
  return {
    authors: (authors.data ?? []).map((a) => ({ value: a.id, label: a.is_active ? a.name : `${a.name} (inactive)` })),
    countries: of("country"),
    regions: of("region"),
    places: of("place"),
    regionsAndPlaces: [...of("region"), ...of("place")],
    tags: (tags.data ?? []).map((t) => ({ value: t.id, label: t.kind === "interest" ? t.name : `${t.name} (${t.kind})` })),
    pois: (pois.data ?? []).map((p) => ({ value: p.id, label: `${p.name} · ${placeName.get(p.destination_id) ?? ""}${p.kind === "activity" ? " (activity)" : ""}` })),
    transfers: (transfers.data ?? []).map((t) => ({
      value: t.id,
      label: `${t.from?.name ?? "?"} to ${t.to?.name ?? "?"} (${t.mode.replace(/_/g, " ")})`,
    })),
  };
}

/* ---- media library ------------------------------------------------------- */

/** Recent editorial images, newest first, optionally filtered by alt text. */
export async function listLibrary(supabase: Supa, q?: string, limit = 60): Promise<AdminMedia[]> {
  let query = supabase
    .from("media")
    .select(MEDIA_COLS)
    .eq("origin", "editorial")
    .eq("visibility", "public")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (q?.trim()) query = query.ilike("alt_text", like(q.trim().slice(0, 100)));
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data.flatMap((m) => {
    const a = toAdminMedia(m);
    return a ? [a] : [];
  });
}
