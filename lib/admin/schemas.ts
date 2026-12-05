import { z } from "zod";
import { sourceSchema } from "@/lib/content/blocks";
import { Constants } from "@/lib/supabase/database.types";
import { CONTENT_TYPES, SLUG_PATTERN } from "./entities";

/*
 * Server-side validation for every admin form (the forms validate too, but
 * these are the rules). Limits mirror the database CHECK constraints so an
 * editor sees a clear message instead of a constraint error. Empty optional
 * fields become null.
 */

const E = Constants.public.Enums;

/** Trimmed text; "" and missing become null. */
export const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .nullish()
    .transform((v) => (v ? v : null));

export const reqText = (min: number, max: number, what: string) =>
  z
    .string()
    .trim()
    .min(min, `${what} is required${min > 1 ? ` (at least ${min} characters)` : ""}.`)
    .max(max, `Keep ${what.toLowerCase()} under ${max} characters.`);

const optInt = (min: number, max: number) => z.coerce.number().int().min(min).max(max).nullish().transform((v) => v ?? null);
const optNum = (min: number, max: number) => z.coerce.number().min(min).max(max).nullish().transform((v) => v ?? null);
const triState = z.boolean().nullish().transform((v) => v ?? null);
const uuidOrNull = z.uuid().nullish().transform((v) => v ?? null);
const stringList = (max: number, itemMax: number) =>
  z
    .array(z.string().trim().max(itemMax))
    .max(max)
    .default([])
    .transform((list) => [...new Set(list.filter(Boolean))]);
const httpsList = z
  .array(z.string().trim())
  .max(20)
  .default([])
  .transform((l) => l.filter(Boolean))
  .refine((l) => l.every((u) => /^https:\/\/\S+$/.test(u)), "Profile links must be https URLs.");

export const slugSchema = z
  .string()
  .trim()
  .min(2, "Add a slug.")
  .max(80, "Keep the slug under 80 characters.")
  .regex(SLUG_PATTERN, "Use lowercase letters, numbers and single hyphens (e.g. radhanagar-beach).");

export const contentTypeSchema = z.enum(CONTENT_TYPES);

/* ---- details (shared by destinations, pois, guides and itineraries) ------ */

const editorialCommon = {
  summary: optText(500),
  quick_answer: optText(600),
  author_id: uuidOrNull,
  fact_checked_by_id: uuidOrNull,
  sources: z.array(sourceSchema).max(30).default([]),
  tag_ids: z.array(z.uuid()).max(30).default([]),
};

const geo = {
  lat: optNum(-90, 90),
  lng: optNum(-180, 180),
};

export const destinationDetailsSchema = z
  .object({
    name: reqText(2, 120, "Name"),
    display_name: optText(160),
    parent_id: uuidOrNull,
    alt_names: stringList(20, 120),
    same_as: httpsList,
    iso_code: optText(10),
    sort_order: z.coerce.number().int().min(0).max(10_000).default(0),
    ...geo,
    ...editorialCommon,
  })
  .strict()
  .refine((v) => (v.lat == null) === (v.lng == null), { message: "Give both latitude and longitude, or neither.", path: ["lng"] });

export const poiDetailsSchema = z
  .object({
    name: reqText(2, 120, "Name"),
    display_name: optText(160),
    destination_id: z.uuid("Choose the place it is in."),
    category: z.enum(E.poi_category),
    area: optText(80),
    alt_names: stringList(20, 120),
    same_as: httpsList,
    ...geo,
    duration_min_minutes: optInt(1, 10_000),
    duration_max_minutes: optInt(1, 10_000),
    best_time_of_day: z.array(z.enum(E.time_of_day)).max(6).default([]),
    best_months: z.array(z.coerce.number().int().min(1).max(12)).max(12).default([]),
    closed_weekdays: z.array(z.coerce.number().int().min(0).max(6)).max(7).default([]),
    price_min_inr: optInt(0, 10_000_000),
    price_max_inr: optInt(0, 10_000_000),
    price_note: optText(300),
    requires_booking: triState,
    permit_required: triState,
    permit_note: optText(300),
    requires_swimming: triState,
    min_age: optInt(0, 99),
    kid_friendly: triState,
    elderly_friendly: triState,
    mobility_friendly: triState,
    flight_buffer_hours: optInt(0, 72),
    ...editorialCommon,
  })
  .strict()
  .refine((v) => (v.lat == null) === (v.lng == null), { message: "Give both latitude and longitude, or neither.", path: ["lng"] })
  .refine((v) => v.duration_min_minutes == null || v.duration_max_minutes == null || v.duration_max_minutes >= v.duration_min_minutes, {
    message: "The longest duration can't be shorter than the shortest.",
    path: ["duration_max_minutes"],
  })
  .refine((v) => v.price_min_inr == null || v.price_max_inr == null || v.price_max_inr >= v.price_min_inr, {
    message: "The highest price can't be lower than the lowest.",
    path: ["price_max_inr"],
  });

export const guideDetailsSchema = z
  .object({
    title: reqText(5, 160, "Title"),
    category: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]{2,40}$/, "Use a short lowercase category like planning or permits."),
    primary_destination_id: uuidOrNull,
    destination_ids: z.array(z.uuid()).max(30).default([]),
    ...editorialCommon,
  })
  .strict();

export const itineraryDetailsSchema = z
  .object({
    title: reqText(5, 160, "Title"),
    region_id: z.uuid("Choose the region."),
    days: z.coerce.number().int().min(1, "At least one day.").max(21, "At most 21 days."),
    traveller_types: z.array(z.enum(E.traveller_type)).max(6).default([]),
    budget_level: z.enum(E.budget_level).nullish().transform((v) => v ?? null),
    est_cost_min_inr: optInt(0, 100_000_000),
    est_cost_max_inr: optInt(0, 100_000_000),
    ...editorialCommon,
  })
  .strict()
  .refine((v) => v.est_cost_min_inr == null || v.est_cost_max_inr == null || v.est_cost_max_inr >= v.est_cost_min_inr, {
    message: "The highest estimate can't be lower than the lowest.",
    path: ["est_cost_max_inr"],
  });

export const authorDetailsSchema = z
  .object({
    name: reqText(2, 100, "Name"),
    slug: slugSchema,
    job_title: optText(120),
    credentials: stringList(10, 200),
    location: optText(120),
    same_as: httpsList,
    is_team: z.boolean().default(false),
    is_active: z.boolean().default(true),
  })
  .strict();

/* ---- creating a page ----------------------------------------------------- */

export const createContentSchema = z
  .object({
    type: contentTypeSchema,
    name: reqText(2, 160, "Name"),
    slug: slugSchema,
    /** Region: its country. Place: its region. Attraction/activity: its place. Itinerary: its region. */
    parent_id: uuidOrNull,
    category: z.string().trim().max(60).nullish(),
    days: z.coerce.number().int().min(1).max(21).nullish(),
  })
  .strict();

/* ---- SEO ---------------------------------------------------------------- */

export const seoSchema = z
  .object({
    slug: slugSchema,
    seo_title: optText(60),
    seo_description: optText(155),
    canonical_path: z
      .string()
      .trim()
      .max(500)
      .nullish()
      .transform((v) => v || null)
      .refine((v) => v == null || /^\/[^\s?#]*$/.test(v), "Use a path on this site, like /guides/best-time-to-visit."),
    og_media_id: uuidOrNull,
    noindex: z.boolean().default(false),
  })
  .strict();

/* ---- FAQs ---------------------------------------------------------------- */

export const faqSchema = z
  .object({
    id: z.uuid().optional(),
    question: reqText(5, 250, "Question"),
    answer: reqText(10, 1500, "Answer"),
    needs_verification: z.boolean().default(true),
    /** Stamp verified_at now (refused while the text still has a TODO-VERIFY placeholder). */
    markVerified: z.boolean().default(false),
  })
  .strict();

/* ---- fact blocks --------------------------------------------------------- */

export const blockSaveSchema = z
  .object({
    id: z.uuid().optional(),
    block_type: z.enum(E.block_type),
    heading: optText(200),
    data: z.unknown(),
    sources: z.array(sourceSchema).max(20).default([]),
    needs_verification: z.boolean().default(true),
    markVerified: z.boolean().default(false),
  })
  .strict();

/* ---- media --------------------------------------------------------------- */

export const registerMediaSchema = z
  .object({
    path: z
      .string()
      .regex(/^editorial\/\d{4}\/[a-f0-9]{24}\.(webp|jpg)$/, "Unexpected upload path."),
    width: z.number().int().positive().max(10_000),
    height: z.number().int().positive().max(10_000),
    alt_text: reqText(5, 250, "Alt text"),
    caption: optText(500),
    credit: optText(200),
    credit_url: z
      .string()
      .trim()
      .nullish()
      .transform((v) => v || null)
      .refine((v) => v == null || /^https:\/\/\S+$/.test(v), "Credit links must be https URLs."),
    license: optText(120),
    is_stock: z.boolean().default(false),
  })
  .strict();

export const mediaMetaSchema = registerMediaSchema.omit({ path: true, width: true, height: true }).extend({ id: z.uuid() });

/** The hero image of a page (an author's photo). The social image is set in the SEO panel; galleries are blocks. */
export const pageMediaSchema = z.object({ hero_media_id: uuidOrNull }).strict();

/* ---- itinerary items ----------------------------------------------------- */

export const itineraryItemSchema = z
  .object({
    day: z.coerce.number().int().min(1).max(21),
    slot: z.enum(E.day_slot),
    poi_id: uuidOrNull,
    transfer_route_id: uuidOrNull,
    custom_title: optText(120),
    notes: optText(1000),
    start_time: z
      .string()
      .trim()
      .nullish()
      .transform((v) => v || null)
      .refine((v) => v == null || /^([01]\d|2[0-3]):[0-5]\d$/.test(v), "Use a 24-hour time like 07:30."),
    duration_minutes: optInt(1, 1440),
  })
  .strict()
  .refine((v) => Boolean(v.poi_id || v.transfer_route_id || v.custom_title), {
    message: "Each stop needs an attraction or activity, a transfer, or a title.",
  })
  .refine((v) => !(v.poi_id && v.transfer_route_id), { message: "A stop can't be both a visit and a transfer." });

export const itineraryItemsSchema = z.array(itineraryItemSchema).max(200);

/* ---- publishing ---------------------------------------------------------- */

export const statusSchema = z
  .object({
    status: z.enum(E.content_status),
    /** Shows a new "Updated" date on the page (content_updated_at). */
    significantUpdate: z.boolean().default(false),
  })
  .strict();

/** First error message from a failed parse, prefixed with its field. */
export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Please check the form.";
  return issue.message;
}

/** Every error message by field path ("sources.0.url"), for inline display. */
export function issuesByPath(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const key = i.path.join(".") || "_";
    out[key] ??= i.message;
  }
  return out;
}
