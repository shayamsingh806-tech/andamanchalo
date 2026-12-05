import { z } from "zod";
import type { Enums } from "@/lib/supabase/database.types";

/*
 * Review input and display vocabulary, shared by the form (client) and the
 * server actions. The database repeats the limits (CHECK constraints and
 * triggers), so a request that skips the form is still held to them.
 */

export const TRAVELLER_TYPES = ["solo", "couple", "honeymoon", "family", "friends", "group"] as const satisfies readonly Enums<"traveller_type">[];
export type TravellerType = (typeof TRAVELLER_TYPES)[number];

/** "Who did you travel with?" answers, as shown on a review. */
export const TRAVELLER_TYPE_LABELS: Record<TravellerType, string> = {
  solo: "Solo traveller",
  couple: "Couple",
  honeymoon: "Honeymoon",
  family: "Family",
  friends: "Friends",
  group: "Group",
};

export const ASPECTS = ["value", "experience", "safety", "staff", "cleanliness"] as const;
export type Aspect = (typeof ASPECTS)[number];

export const ASPECT_LABELS: Record<Aspect, string> = {
  value: "Value for money",
  experience: "Experience",
  safety: "Safety",
  staff: "Staff / guide",
  cleanliness: "Cleanliness",
};

export type ReviewTargetKind = "destination" | "attraction" | "activity" | "company";

/** The aspects worth asking about for each kind of thing reviewed ("where relevant"). */
export const ASPECTS_FOR: Record<ReviewTargetKind, readonly Aspect[]> = {
  attraction: ["experience", "value", "cleanliness", "safety"],
  activity: ["experience", "value", "safety", "staff"],
  destination: ["experience", "value", "safety", "cleanliness"],
  company: ["experience", "value", "staff"],
};

/** "Report review" / "Report story" reasons (content_reports.reason). */
export const REPORT_REASON_LABELS: Record<Enums<"report_reason">, string> = {
  spam: "Spam or advertising",
  offensive: "Offensive or abusive",
  personal_data: "Shares someone's personal details",
  fake: "Fake, or not a real visit",
  off_topic: "Not about this place",
  other: "Something else",
};
export type ReportReason = Enums<"report_reason">;

export const REVIEW_LIMITS = {
  titleMin: 3,
  titleMax: 120,
  bodyMin: 50,
  bodyMax: 5000,
  tipsMax: 1000,
  photos: 6,
  captionMax: 200,
} as const;

/** What a review is about. `company` reviews are about Andaman Chalo itself. */
export const reviewTargetSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("poi"), id: z.uuid() }),
  z.object({ type: z.literal("destination"), id: z.uuid() }),
  z.object({ type: z.literal("company") }),
]);
export type ReviewTarget = z.infer<typeof reviewTargetSchema>;

/** Cache-tag / aggregate key of a target: a destination or POI id, or "company". */
export const targetKey = (t: ReviewTarget): string => (t.type === "company" ? "company" : t.id);

const stars = z.number().int().min(1, "Choose a rating.").max(5);
const optionalStars = stars.nullable().optional().transform((v) => v ?? null);

/** "2026-11" for the month visited; the server also refuses future months. */
export const visitedMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose the month you visited.")
  .refine((v) => v >= "2000-01", "Choose the month you visited.");

/** A photo already uploaded to the private ugc-pending bucket, under the user's folder. */
export const uploadedPhotoSchema = z
  .object({
    path: z
      .string()
      .max(200)
      .regex(/^[0-9a-f-]{36}\/[A-Za-z0-9_-]{8,64}\.(jpg|jpeg|png|webp)$/, "Photo upload failed. Please try again."),
    caption: z.string().trim().max(REVIEW_LIMITS.captionMax).optional().transform((v) => v || null),
    width: z.number().int().positive().max(20000).optional(),
    height: z.number().int().positive().max(20000).optional(),
  })
  .strict();
export type UploadedPhoto = z.input<typeof uploadedPhotoSchema>;

export const reviewInputSchema = z
  .object({
    target: reviewTargetSchema,
    rating: stars,
    aspects: z
      .object({
        value: optionalStars,
        experience: optionalStars,
        safety: optionalStars,
        staff: optionalStars,
        cleanliness: optionalStars,
      })
      .partial()
      .strict()
      .default({}),
    title: z
      .string()
      .trim()
      .min(REVIEW_LIMITS.titleMin, "Give your review a short title.")
      .max(REVIEW_LIMITS.titleMax, `Keep the title under ${REVIEW_LIMITS.titleMax} characters.`),
    body: z
      .string()
      .trim()
      .min(REVIEW_LIMITS.bodyMin, `Please write at least ${REVIEW_LIMITS.bodyMin} characters about your visit.`)
      .max(REVIEW_LIMITS.bodyMax, `Keep your review under ${REVIEW_LIMITS.bodyMax} characters.`),
    tips: z
      .string()
      .trim()
      .max(REVIEW_LIMITS.tipsMax, `Keep tips under ${REVIEW_LIMITS.tipsMax} characters.`)
      .optional()
      .transform((v) => v || null),
    visitedMonth: visitedMonthSchema,
    travellerType: z.enum(TRAVELLER_TYPES, "Tell us who you travelled with."),
    /** Photos to keep or add: existing ones by media id, new ones by upload path. */
    keepPhotoIds: z.array(z.uuid()).max(REVIEW_LIMITS.photos).default([]),
    newPhotos: z.array(uploadedPhotoSchema).max(REVIEW_LIMITS.photos).default([]),
    turnstileToken: z.string().max(2048).nullable().optional(),
  })
  .strict()
  .refine((v) => v.keepPhotoIds.length + v.newPhotos.length <= REVIEW_LIMITS.photos, {
    message: `You can add up to ${REVIEW_LIMITS.photos} photos.`,
    path: ["newPhotos"],
  });
export type ReviewInput = z.input<typeof reviewInputSchema>;
export type ParsedReviewInput = z.output<typeof reviewInputSchema>;

/** "2026-11" -> "2026-11-01" (reviews.visited_month). */
export const monthToDate = (month: string) => `${month}-01`;

/* ---- listing: sort and filter -------------------------------------------- */

export const REVIEW_SORTS = ["recent", "helpful", "highest", "lowest"] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number];

export const REVIEW_SORT_LABELS: Record<ReviewSort, string> = {
  recent: "Most recent",
  helpful: "Most helpful",
  highest: "Highest rated",
  lowest: "Lowest rated",
};

export const REVIEWS_PER_PAGE = 5;

export interface ReviewQuery {
  sort: ReviewSort;
  travellerType: TravellerType | null;
  rating: number | null;
  page: number;
}

export const DEFAULT_REVIEW_QUERY: ReviewQuery = { sort: "recent", travellerType: null, rating: null, page: 1 };

/** Parse list options from URL search params; anything unknown falls back to the default. */
export function parseReviewQuery(params: URLSearchParams): ReviewQuery {
  const sort = params.get("sort");
  const type = params.get("type");
  const rating = Number(params.get("rating"));
  const page = Number(params.get("page"));
  return {
    sort: (REVIEW_SORTS as readonly string[]).includes(sort ?? "") ? (sort as ReviewSort) : "recent",
    travellerType: (TRAVELLER_TYPES as readonly string[]).includes(type ?? "") ? (type as TravellerType) : null,
    rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null,
    page: Number.isInteger(page) && page >= 1 && page <= 200 ? page : 1,
  };
}

export function reviewQueryParams(target: ReviewTarget, q: ReviewQuery): URLSearchParams {
  const p = new URLSearchParams({ target: target.type === "company" ? "company" : `${target.type}:${target.id}` });
  if (q.sort !== "recent") p.set("sort", q.sort);
  if (q.travellerType) p.set("type", q.travellerType);
  if (q.rating) p.set("rating", String(q.rating));
  if (q.page > 1) p.set("page", String(q.page));
  return p;
}

/** "poi:<uuid>" | "destination:<uuid>" | "company" -> target, or null. */
export function parseTargetParam(value: string | null): ReviewTarget | null {
  if (value === "company") return { type: "company" };
  const m = /^(poi|destination):([0-9a-f-]{36})$/.exec(value ?? "");
  if (!m) return null;
  const parsed = reviewTargetSchema.safeParse({ type: m[1], id: m[2] });
  return parsed.success ? parsed.data : null;
}
