"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { blockDataSchemas, type BlockType } from "@/lib/content/blocks";
import { cleanRichDoc, isAllowedRichHref, richDocSchema } from "@/lib/content/rich-text";
import { collectTodos } from "@/lib/content/todo";
import { CONTENT_INDEX_TAG, entityTag } from "@/lib/data/tags";
import { kickSearchWorker } from "@/lib/search/worker";
import type { Json, TablesUpdate } from "@/lib/supabase/database.types";
import { dbError, fail, invalid, staff, type AdminResult } from "./action-kit";
import { listLibrary, toAdminMedia, type AdminMedia, type Supa } from "./content";
import { CONTENT_TYPE_INFO, type ContentType } from "./entities";
import { blurPlaceholder } from "./media";
import {
  authorDetailsSchema,
  blockSaveSchema,
  contentTypeSchema,
  createContentSchema,
  destinationDetailsSchema,
  faqSchema,
  guideDetailsSchema,
  issuesByPath,
  itineraryDetailsSchema,
  itineraryItemsSchema,
  mediaMetaSchema,
  pageMediaSchema,
  poiDetailsSchema,
  registerMediaSchema,
  seoSchema,
  statusSchema,
} from "./schemas";

/*
 * Content editing actions (spec §11). Each one checks the role, validates on
 * the server, and writes with the editor's own client, so row-level security
 * applies again. After a change the page's cache tag is refreshed; for
 * published pages the content index (lists, sitemaps, related links) is
 * refreshed too and search re-indexing is started.
 */

export type { AdminResult } from "./action-kit";

const NOT_EDITOR = fail("Only editors can change content.");
const idSchema = z.uuid();

function target(type: unknown, id: unknown): { type: ContentType; id: string } | null {
  const t = contentTypeSchema.safeParse(type);
  const i = idSchema.safeParse(id);
  return t.success && i.success ? { type: t.data, id: i.data } : null;
}

/** Refresh caches after a change. `published` is true when the page is (or just was) public. */
function refreshPublic(type: ContentType, id: string, published: boolean) {
  updateTag(entityTag(CONTENT_TYPE_INFO[type].tag, id));
  if (published) {
    updateTag(CONTENT_INDEX_TAG);
    kickSearchWorker();
  }
}

/** The page's status (null when it doesn't exist or isn't visible to this user). */
async function statusOf(supabase: Supa, type: ContentType, id: string): Promise<string | null> {
  const info = CONTENT_TYPE_INFO[type];
  if (info.table === "authors") {
    const { data } = await supabase.from("authors").select("is_active").eq("id", id).maybeSingle();
    return data ? (data.is_active ? "published" : "archived") : null;
  }
  const { data } = await supabase.from(info.table).select("status").eq("id", id).maybeSingle();
  return data?.status ?? null;
}

/**
 * Bump the page's updated_at after a child row (block, FAQ, image) changes,
 * so sitemaps show the new date and the search index re-embeds the page.
 */
async function touch(supabase: Supa, type: ContentType, id: string) {
  const info = CONTENT_TYPE_INFO[type];
  await supabase.from(info.table).update({ updated_at: new Date().toISOString() }).eq("id", id);
}

/* ---- create -------------------------------------------------------------- */

export async function createContent(input: unknown): Promise<AdminResult<{ id: string }>> {
  const parsed = createContentSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const { type, name, slug, parent_id, category, days } = parsed.data;
  const info = CONTENT_TYPE_INFO[type];
  const { supabase } = ctx;

  const needsParent = type === "region" || type === "place" || type === "attraction" || type === "activity" || type === "itinerary";
  if (needsParent && !parent_id) return fail("Choose where this page belongs.", { parent_id: "Required." });

  let result;
  switch (info.table) {
    case "destinations":
      result = await supabase
        .from("destinations")
        .insert({ kind: info.kind as "place", name, slug, parent_id: type === "country" ? null : parent_id, status: "draft" })
        .select("id")
        .single();
      break;
    case "pois":
      result = await supabase
        .from("pois")
        .insert({
          kind: info.kind as "attraction",
          name,
          slug,
          destination_id: parent_id!,
          category: (category as "beach") || "other",
          status: "draft",
        })
        .select("id")
        .single();
      break;
    case "guides":
      result = await supabase
        .from("guides")
        .insert({ title: name, slug, category: category?.trim().toLowerCase() || "planning", status: "draft" })
        .select("id")
        .single();
      break;
    case "itinerary_templates":
      result = await supabase
        .from("itinerary_templates")
        .insert({ title: name, slug, region_id: parent_id!, days: days ?? 3, status: "draft" })
        .select("id")
        .single();
      break;
    case "authors":
      result = await supabase.from("authors").insert({ name, slug, is_active: false }).select("id").single();
      break;
  }
  if (result.error) return dbError(result.error);
  return { ok: true, id: result.data.id };
}

/* ---- details ------------------------------------------------------------- */

const TAG_TABLES = {
  destinations: { table: "destination_tags", column: "destination_id" },
  pois: { table: "poi_tags", column: "poi_id" },
  guides: { table: "guide_tags", column: "guide_id" },
  itinerary_templates: { table: "itinerary_template_tags", column: "itinerary_template_id" },
} as const;

/** Replace a page's tags with `tagIds`. */
async function setTags(supabase: Supa, type: ContentType, id: string, tagIds: string[]) {
  const table = CONTENT_TYPE_INFO[type].table;
  if (table === "authors") return null;
  const t = TAG_TABLES[table];
  // Each join table has the same shape: (<owner>_id, tag_id).
  const client = supabase as unknown as {
    from: (name: string) => {
      delete: () => { eq: (c: string, v: string) => Promise<{ error: { code?: string; message: string } | null }> };
      insert: (rows: object[]) => Promise<{ error: { code?: string; message: string } | null }>;
    };
  };
  const del = await client.from(t.table).delete().eq(t.column, id);
  if (del.error) return del.error;
  if (!tagIds.length) return null;
  const ins = await client.from(t.table).insert(tagIds.map((tag_id) => ({ [t.column]: id, tag_id })));
  return ins.error;
}

export async function saveDetails(type: unknown, id: unknown, input: unknown): Promise<AdminResult> {
  const t = target(type, id);
  if (!t) return fail("Invalid request.");
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const { supabase } = ctx;
  const info = CONTENT_TYPE_INFO[t.type];

  let error: { code?: string; message: string } | null = null;
  let tagIds: string[] = [];

  if (info.table === "authors") {
    const parsed = authorDetailsSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    ({ error } = await supabase.from("authors").update(parsed.data).eq("id", t.id));
  } else if (info.table === "destinations") {
    const parsed = destinationDetailsSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { tag_ids, ...values } = parsed.data;
    tagIds = tag_ids;
    // The tree is country > region > place.
    const parentKind = { country: null, region: "country", place: "region" }[info.kind as "country"];
    if (!parentKind) values.parent_id = null;
    else {
      if (!values.parent_id) return fail(`Choose the ${parentKind} this ${info.label.toLowerCase()} is in.`, { parent_id: "Required." });
      const { data: parent } = await supabase.from("destinations").select("kind").eq("id", values.parent_id).maybeSingle();
      if (parent?.kind !== parentKind) return fail(`The parent must be a ${parentKind}.`, { parent_id: "Wrong kind." });
    }
    ({ error } = await supabase
      .from("destinations")
      .update({ ...values, sources: values.sources as Json })
      .eq("id", t.id));
  } else if (info.table === "pois") {
    const parsed = poiDetailsSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { tag_ids, ...values } = parsed.data;
    tagIds = tag_ids;
    const { data: place } = await supabase.from("destinations").select("kind").eq("id", values.destination_id).maybeSingle();
    if (place?.kind !== "place") return fail("Choose a place (not a region or country).", { destination_id: "Must be a place." });
    ({ error } = await supabase
      .from("pois")
      .update({ ...values, sources: values.sources as Json })
      .eq("id", t.id));
  } else if (info.table === "guides") {
    const parsed = guideDetailsSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { tag_ids, destination_ids, ...values } = parsed.data;
    tagIds = tag_ids;
    ({ error } = await supabase
      .from("guides")
      .update({ ...values, sources: values.sources as Json })
      .eq("id", t.id));
    if (!error) {
      const del = await supabase.from("guide_destinations").delete().eq("guide_id", t.id);
      error = del.error;
      const ids = [...new Set([...destination_ids, ...(values.primary_destination_id ? [values.primary_destination_id] : [])])];
      if (!error && ids.length) {
        ({ error } = await supabase.from("guide_destinations").insert(ids.map((destination_id) => ({ guide_id: t.id, destination_id }))));
      }
    }
  } else {
    const parsed = itineraryDetailsSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const { tag_ids, ...values } = parsed.data;
    tagIds = tag_ids;
    ({ error } = await supabase
      .from("itinerary_templates")
      .update({ ...values, sources: values.sources as Json })
      .eq("id", t.id));
  }
  if (error) return dbError(error);
  const tagError = await setTags(supabase, t.type, t.id, tagIds);
  if (tagError) return dbError(tagError);

  const status = await statusOf(supabase, t.type, t.id);
  refreshPublic(t.type, t.id, status === "published");
  return { ok: true };
}

/* ---- body (rich text) ---------------------------------------------------- */

const MAX_BODY_JSON = 200_000;

export async function saveBody(type: unknown, id: unknown, doc: unknown): Promise<AdminResult> {
  const t = target(type, id);
  if (!t) return fail("Invalid request.");
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const cleaned = cleanRichDoc(doc, { headings: [2, 3, 4], code: true, isAllowedHref: isAllowedRichHref });
  const parsed = richDocSchema.safeParse(cleaned);
  if (!parsed.success) return fail("The text couldn't be saved: it contains formatting the site can't show.");
  if (JSON.stringify(parsed.data).length > MAX_BODY_JSON) return fail("This text is too long to save in one piece. Split it into sections or blocks.");
  const body = parsed.data.content.length ? (parsed.data as unknown as Json) : null;

  const info = CONTENT_TYPE_INFO[t.type];
  const { error } =
    info.table === "authors"
      ? await ctx.supabase.from("authors").update({ bio: body }).eq("id", t.id)
      : await ctx.supabase.from(info.table).update({ body }).eq("id", t.id);
  if (error) return dbError(error);
  refreshPublic(t.type, t.id, (await statusOf(ctx.supabase, t.type, t.id)) === "published");
  return { ok: true };
}

/* ---- fact blocks ------------------------------------------------------------ */

/**
 * Drop empty optional values the forms send ("" strings, blank list items,
 * rows with nothing filled in) so the block schemas see absent fields.
 */
function prune(value: unknown): unknown {
  if (typeof value === "string") {
    const v = value.trim();
    return v ? v : undefined;
  }
  if (Array.isArray(value)) {
    return value.map(prune).filter((v) => v !== undefined);
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      // Rich text documents are cleaned by cleanRichDoc instead.
      if (k === "doc") {
        out[k] = v;
        continue;
      }
      const p = prune(v);
      if (p !== undefined) out[k] = p;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return value ?? undefined;
}

/** Validate a block's data for its type; rich text is cleaned first. */
function parseBlockData(type: BlockType, data: unknown) {
  let value = prune(data) ?? {};
  if (type === "rich_text" && value && typeof value === "object") {
    const doc = cleanRichDoc((value as { doc?: unknown }).doc, { headings: [3, 4], code: true, isAllowedHref: isAllowedRichHref });
    value = { doc };
  }
  if (type === "table" && value && typeof value === "object") {
    // Rows must be as wide as the header.
    const v = value as { columns?: string[]; rows?: string[][] };
    const width = v.columns?.length ?? 0;
    v.rows = (v.rows ?? []).filter((r) => r.length).map((r) => [...r, ...Array(Math.max(0, width - r.length)).fill("-")].slice(0, width));
  }
  return blockDataSchemas[type].safeParse(value);
}

const ownerSchema = z.object({ type: contentTypeSchema, id: z.uuid() });

function ownerColumnOf(type: ContentType) {
  const col = CONTENT_TYPE_INFO[type].ownerColumn;
  if (!col) throw new Error(`${type} has no blocks or FAQs`);
  return col;
}

const todoMessage = (notes: string[]) =>
  `This still contains ${notes.length === 1 ? "a placeholder" : `${notes.length} placeholders`} (TODO-VERIFY: ${notes[0]}). Replace ${notes.length === 1 ? "it" : "them"} with checked facts before marking it verified.`;

export async function saveBlock(owner: unknown, input: unknown): Promise<AdminResult<{ id: string }>> {
  const o = ownerSchema.safeParse(owner);
  const parsed = blockSaveSchema.safeParse(input);
  if (!o.success || !parsed.success) return parsed.success ? fail("Invalid request.") : invalid(parsed.error);
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const { supabase, userId } = ctx;
  const col = ownerColumnOf(o.data.type);
  const { id, block_type, heading, sources, markVerified } = parsed.data;

  const data = parseBlockData(block_type, parsed.data.data);
  if (!data.success) {
    const issue = data.error.issues[0];
    return fail(`Check the block: ${issue ? `${issue.path.join(" › ") || "content"}: ${issue.message}` : "invalid content"}.`, issuesByPath(data.error));
  }
  const todos = collectTodos([data.data, heading]);
  if (markVerified && todos.length) return fail(todoMessage(todos));

  const values = {
    block_type,
    heading,
    data: data.data as Json,
    sources: sources as Json,
    needs_verification: markVerified ? false : parsed.data.needs_verification || todos.length > 0,
    ...(markVerified ? { verified_at: new Date().toISOString(), verified_by: userId } : {}),
  };

  let savedId = id;
  if (id) {
    const { data: row, error } = await supabase.from("content_blocks").update(values).eq("id", id).eq(col, o.data.id).select("id").maybeSingle();
    if (error) return dbError(error);
    if (!row) return fail("This block no longer exists. Reload the page.");
  } else {
    const { data: last } = await supabase
      .from("content_blocks")
      .select("position")
      .eq(col, o.data.id)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: row, error } = await supabase
      .from("content_blocks")
      .insert({ ...values, [col]: o.data.id, position: (last?.position ?? -1) + 1 })
      .select("id")
      .single();
    if (error) return dbError(error);
    savedId = row.id;
  }
  await touch(supabase, o.data.type, o.data.id);
  refreshPublic(o.data.type, o.data.id, (await statusOf(supabase, o.data.type, o.data.id)) === "published");
  return {
    ok: true,
    id: savedId!,
    warning: todos.length && !markVerified ? "Saved. It still has TODO-VERIFY placeholders, which never show on the live site." : undefined,
  };
}

export async function deleteChild(owner: unknown, kind: unknown, childId: unknown): Promise<AdminResult> {
  const o = ownerSchema.safeParse(owner);
  const k = z.enum(["block", "faq"]).safeParse(kind);
  const c = idSchema.safeParse(childId);
  if (!o.success || !k.success || !c.success) return fail("Invalid request.");
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const table = k.data === "block" ? "content_blocks" : "faqs";
  const { error } = await ctx.supabase.from(table).delete().eq("id", c.data).eq(ownerColumnOf(o.data.type), o.data.id);
  if (error) return dbError(error);
  await touch(ctx.supabase, o.data.type, o.data.id);
  refreshPublic(o.data.type, o.data.id, (await statusOf(ctx.supabase, o.data.type, o.data.id)) === "published");
  return { ok: true };
}

/** Move a block or FAQ one place up or down, renumbering the list. */
export async function moveChild(owner: unknown, kind: unknown, childId: unknown, direction: unknown): Promise<AdminResult> {
  const o = ownerSchema.safeParse(owner);
  const k = z.enum(["block", "faq"]).safeParse(kind);
  const c = idSchema.safeParse(childId);
  const d = z.enum(["up", "down"]).safeParse(direction);
  if (!o.success || !k.success || !c.success || !d.success) return fail("Invalid request.");
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const table = k.data === "block" ? "content_blocks" : "faqs";
  const col = ownerColumnOf(o.data.type);
  const { data: rows, error } = await ctx.supabase.from(table).select("id, position").eq(col, o.data.id).order("position").order("created_at");
  if (error) return dbError(error);
  const ids = rows.map((r) => r.id);
  const at = ids.indexOf(c.data);
  const to = d.data === "up" ? at - 1 : at + 1;
  if (at < 0 || to < 0 || to >= ids.length) return { ok: true };
  [ids[at], ids[to]] = [ids[to]!, ids[at]!];
  for (const [position, rowId] of ids.entries()) {
    if (rows.find((r) => r.id === rowId)?.position === position) continue;
    const { error: e } = await ctx.supabase.from(table).update({ position }).eq("id", rowId);
    if (e) return dbError(e);
  }
  await touch(ctx.supabase, o.data.type, o.data.id);
  refreshPublic(o.data.type, o.data.id, (await statusOf(ctx.supabase, o.data.type, o.data.id)) === "published");
  return { ok: true };
}

/* ---- FAQs ---------------------------------------------------------------- */

export async function saveFaq(owner: unknown, input: unknown): Promise<AdminResult<{ id: string }>> {
  const o = ownerSchema.safeParse(owner);
  const parsed = faqSchema.safeParse(input);
  if (!o.success || !parsed.success) return parsed.success ? fail("Invalid request.") : invalid(parsed.error);
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const { supabase } = ctx;
  const col = ownerColumnOf(o.data.type);
  const { id, question, answer, markVerified } = parsed.data;
  const todos = collectTodos([question, answer]);
  if (markVerified && todos.length) return fail(todoMessage(todos));
  const values = {
    question,
    answer,
    needs_verification: markVerified ? false : parsed.data.needs_verification || todos.length > 0,
    ...(markVerified ? { verified_at: new Date().toISOString() } : {}),
  };

  let savedId = id;
  if (id) {
    const { data: row, error } = await supabase.from("faqs").update(values).eq("id", id).eq(col, o.data.id).select("id").maybeSingle();
    if (error) return dbError(error);
    if (!row) return fail("This question no longer exists. Reload the page.");
  } else {
    const { data: last } = await supabase.from("faqs").select("position").eq(col, o.data.id).order("position", { ascending: false }).limit(1).maybeSingle();
    const { data: row, error } = await supabase
      .from("faqs")
      .insert({ ...values, [col]: o.data.id, position: (last?.position ?? -1) + 1 })
      .select("id")
      .single();
    if (error) return dbError(error);
    savedId = row.id;
  }
  await touch(supabase, o.data.type, o.data.id);
  refreshPublic(o.data.type, o.data.id, (await statusOf(supabase, o.data.type, o.data.id)) === "published");
  return {
    ok: true,
    id: savedId!,
    warning: todos.length && !markVerified ? "Saved. Questions with TODO-VERIFY placeholders are hidden on the live site." : undefined,
  };
}

/* ---- SEO ----------------------------------------------------------------- */

export async function saveSeo(type: unknown, id: unknown, input: unknown): Promise<AdminResult> {
  const t = target(type, id);
  if (!t) return fail("Invalid request.");
  const parsed = seoSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const info = CONTENT_TYPE_INFO[t.type];
  if (info.table === "authors") return fail("Authors have no SEO settings.");

  const before = await ctx.supabase.from(info.table).select("slug, status").eq("id", t.id).maybeSingle();
  if (!before.data) return fail("This page no longer exists.");
  if (parsed.data.og_media_id && !(await isPublicImage(ctx.supabase, parsed.data.og_media_id))) {
    return fail("The social image can't be used on pages. Choose another.");
  }
  const { error } = await ctx.supabase.from(info.table).update(parsed.data).eq("id", t.id);
  if (error) return dbError(error);
  const published = before.data.status === "published";
  refreshPublic(t.type, t.id, published);
  return {
    ok: true,
    warning:
      published && before.data.slug !== parsed.data.slug
        ? "The address changed. The old address now redirects to the new one (see Redirects)."
        : undefined,
  };
}

/* ---- publishing ---------------------------------------------------------- */

export async function setStatus(type: unknown, id: unknown, input: unknown): Promise<AdminResult> {
  const t = target(type, id);
  if (!t) return fail("Invalid request.");
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const { supabase } = ctx;
  const info = CONTENT_TYPE_INFO[t.type];
  const { status, significantUpdate } = parsed.data;

  if (info.table === "authors") {
    if (status !== "published" && status !== "archived") return fail("Authors are either active or inactive.");
    const { error } = await supabase.from("authors").update({ is_active: status === "published" }).eq("id", t.id);
    if (error) return dbError(error);
    refreshPublic(t.type, t.id, true);
    return { ok: true };
  }

  const { data: before } = await supabase.from(info.table).select("status, summary").eq("id", t.id).maybeSingle();
  if (!before) return fail("This page no longer exists.");
  if (status === "published" && !before.summary) return fail("Add a summary (Details tab) before publishing: it is the page's description in lists and search.");

  const values: TablesUpdate<"guides"> = { status };
  if (significantUpdate) values.content_updated_at = new Date().toISOString();
  const { error } = await supabase
    .from(info.table as "guides")
    .update(values)
    .eq("id", t.id);
  if (error) return dbError(error);

  let warning: string | undefined;
  if (status === "published") {
    // A page under an unpublished parent stays hidden (no orphan URLs).
    const parentId =
      info.table === "destinations"
        ? (await supabase.from("destinations").select("parent_id").eq("id", t.id).single()).data?.parent_id
        : info.table === "pois"
          ? (await supabase.from("pois").select("destination_id").eq("id", t.id).single()).data?.destination_id
          : null;
    if (parentId) {
      const { data: parent } = await supabase.from("destinations").select("name, status").eq("id", parentId).maybeSingle();
      if (parent && parent.status !== "published") {
        warning = `Published, but it stays hidden until ${parent.name} is published too.`;
      }
    }
  }
  refreshPublic(t.type, t.id, status === "published" || before.status === "published");
  return { ok: true, warning };
}

/** Permanently delete a page (admins only; editors archive instead). */
export async function deleteContent(type: unknown, id: unknown): Promise<AdminResult> {
  const t = target(type, id);
  if (!t) return fail("Invalid request.");
  const ctx = await staff(["admin"]);
  if (!ctx) return fail("Only admins can delete pages. Archive it instead.");
  const info = CONTENT_TYPE_INFO[t.type];
  const status = await statusOf(ctx.supabase, t.type, t.id);
  const { error } = await ctx.supabase.from(info.table).delete().eq("id", t.id);
  if (error) return dbError(error);
  refreshPublic(t.type, t.id, status === "published");
  return { ok: true };
}

/* ---- images -------------------------------------------------------------- */

/**
 * Record an image the editor's browser just uploaded to media-public
 * (compressed, metadata stripped), with a tiny blur placeholder for loading.
 */
export async function registerMedia(input: unknown): Promise<AdminResult<{ media: AdminMedia }>> {
  const parsed = registerMediaSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const { supabase } = ctx;
  const { path, ...meta } = parsed.data;
  const file = await supabase.storage.from("media-public").download(path);
  if (file.error || !file.data) return fail("The upload wasn't found. Please upload the image again.");
  const blur = await blurPlaceholder(Buffer.from(await file.data.arrayBuffer())).catch(() => null);
  const { data, error } = await supabase
    .from("media")
    .insert({ bucket: "media-public", path, origin: "editorial", visibility: "public", blur_data_url: blur, ...meta })
    .select("id, bucket, path, alt_text, caption, credit, credit_url, license, is_stock, width, height")
    .single();
  if (error) return dbError(error);
  return { ok: true, media: toAdminMedia(data)! };
}

/** Edit an image's alt text, caption and credit (everywhere it is used). */
export async function updateMediaMeta(input: unknown): Promise<AdminResult> {
  const parsed = mediaMetaSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const { id, ...values } = parsed.data;
  const { error } = await ctx.supabase.from("media").update(values).eq("id", id).eq("origin", "editorial");
  if (error) return dbError(error);
  // Alt text shows on every page using the image.
  updateTag(CONTENT_INDEX_TAG);
  return { ok: true };
}

/** Search the editorial image library (for the picker). */
export async function searchLibrary(q: unknown): Promise<AdminResult<{ media: AdminMedia[] }>> {
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const text = typeof q === "string" ? q : "";
  return { ok: true, media: await listLibrary(ctx.supabase, text) };
}

/** The hero image of a page; an author's photo. */
export async function savePageMedia(type: unknown, id: unknown, input: unknown): Promise<AdminResult> {
  const t = target(type, id);
  if (!t) return fail("Invalid request.");
  const parsed = pageMediaSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const { supabase } = ctx;
  const { hero_media_id } = parsed.data;
  if (hero_media_id && !(await isPublicImage(supabase, hero_media_id))) return fail("This image can't be used on pages. Choose another.");

  const info = CONTENT_TYPE_INFO[t.type];
  const { error } =
    info.table === "authors"
      ? await supabase.from("authors").update({ photo_media_id: hero_media_id }).eq("id", t.id)
      : await supabase.from(info.table).update({ hero_media_id }).eq("id", t.id);
  if (error) return dbError(error);
  refreshPublic(t.type, t.id, (await statusOf(supabase, t.type, t.id)) === "published");
  return { ok: true };
}

/** Only public editorial or published traveller images may appear on pages. */
async function isPublicImage(supabase: Supa, id: string): Promise<boolean> {
  const { data } = await supabase.from("media").select("visibility, bucket").eq("id", id).maybeSingle();
  return Boolean(data && data.visibility === "public" && data.bucket !== "ugc-pending");
}

/* ---- itinerary days and stops --------------------------------------------- */

export async function saveItineraryItems(id: unknown, input: unknown): Promise<AdminResult> {
  const i = idSchema.safeParse(id);
  if (!i.success) return fail("Invalid request.");
  const parsed = itineraryItemsSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const stop = typeof issue?.path[0] === "number" ? `Stop ${issue.path[0] + 1}: ` : "";
    return fail(`${stop}${issue?.message ?? "Check the stops."}`);
  }
  const ctx = await staff(["editor"]);
  if (!ctx) return NOT_EDITOR;
  const { supabase } = ctx;
  const { data: tpl } = await supabase.from("itinerary_templates").select("days, status").eq("id", i.data).maybeSingle();
  if (!tpl) return fail("This itinerary no longer exists.");
  const tooLate = parsed.data.find((it) => it.day > tpl.days);
  if (tooLate) return fail(`A stop is on day ${tooLate.day}, but the itinerary has ${tpl.days} days. Change the length in Details first.`);

  // Positions count within each day and slot, in the order given.
  const counters = new Map<string, number>();
  const rows = parsed.data.map((it) => {
    const key = `${it.day}:${it.slot}`;
    const position = counters.get(key) ?? 0;
    counters.set(key, position + 1);
    return { ...it, template_id: i.data, position };
  });
  const del = await supabase.from("itinerary_template_items").delete().eq("template_id", i.data);
  if (del.error) return dbError(del.error);
  if (rows.length) {
    const ins = await supabase.from("itinerary_template_items").insert(rows);
    if (ins.error) return dbError(ins.error);
  }
  await touch(supabase, "itinerary", i.data);
  refreshPublic("itinerary", i.data, tpl.status === "published");
  return { ok: true };
}
