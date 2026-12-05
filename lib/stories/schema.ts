import { z } from "zod";
import { cleanRichDoc, richDocSchema, richTextLinks, richTextToPlain, type RichDoc } from "@/lib/content/rich-text";
import { uploadedPhotoSchema } from "@/lib/reviews/schema";

/*
 * Traveller story input, shared by the editor and the server action. The
 * body is Tiptap JSON limited to what the site renders (lib/content/rich-text);
 * the database caps its stored size and repeats the other limits.
 */

export const STORY_LIMITS = {
  titleMin: 5,
  titleMax: 120,
  excerptMax: 300,
  bodyMinChars: 300,
  bodyMaxChars: 30_000,
  photos: 30,
  places: 10,
  pois: 20,
} as const;

const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.")
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Use a valid date.");

/** Links travellers may add: https URLs and paths on this site. */
export const isAllowedStoryHref = (href: string) => /^\/(?!\/)/.test(href) || /^https:\/\/[^\s]+$/.test(href);

/**
 * Reduce editor output to what stories may contain before validating it:
 * bold, italic and allowed links; headings at levels 2-3; lists, quotes and
 * rules. Anything else keeps its text and loses its formatting.
 */
export const cleanStoryDoc = (value: unknown): unknown =>
  cleanRichDoc(value, { headings: [2, 3], code: false, isAllowedHref: isAllowedStoryHref });

/** Every link in a story body, so the pre-screen sees them too. */
export const storyLinks = (doc: RichDoc): string[] => richTextLinks(doc);

export const storyInputSchema = z
  .object({
    /** Set when editing one of your stories. */
    id: z.uuid().optional(),
    title: z
      .string()
      .trim()
      .min(STORY_LIMITS.titleMin, "Give your story a title (at least 5 characters).")
      .max(STORY_LIMITS.titleMax, `Keep the title under ${STORY_LIMITS.titleMax} characters.`),
    excerpt: z
      .string()
      .trim()
      .max(STORY_LIMITS.excerptMax, `Keep the summary under ${STORY_LIMITS.excerptMax} characters.`)
      .optional()
      .transform((v) => v || null),
    body: z.preprocess(cleanStoryDoc, richDocSchema).refine(
      (doc) => {
        const n = richTextToPlain(doc).length;
        return n >= STORY_LIMITS.bodyMinChars && n <= STORY_LIMITS.bodyMaxChars;
      },
      { message: `Write at least ${STORY_LIMITS.bodyMinChars} characters (and under ${STORY_LIMITS.bodyMaxChars.toLocaleString("en-IN")}).` },
    ),
    /** Cover: keep the current one (its media id), upload a new one, or none. */
    keepCoverId: z.uuid().nullable().optional(),
    newCover: uploadedPhotoSchema.nullable().optional(),
    keepPhotoIds: z.array(z.uuid()).max(STORY_LIMITS.photos).default([]),
    newPhotos: z.array(uploadedPhotoSchema).max(STORY_LIMITS.photos).default([]),
    destinationIds: z.array(z.uuid()).max(STORY_LIMITS.places, `Choose up to ${STORY_LIMITS.places} places.`).default([]),
    poiIds: z.array(z.uuid()).max(STORY_LIMITS.pois, `Choose up to ${STORY_LIMITS.pois} attractions or activities.`).default([]),
    tripStart: isoDay.nullable().optional().transform((v) => v ?? null),
    tripEnd: isoDay.nullable().optional().transform((v) => v ?? null),
    tripId: z.uuid().nullable().optional().transform((v) => v ?? null),
    turnstileToken: z.string().max(2048).nullable().optional(),
  })
  .strict()
  .refine((v) => v.keepPhotoIds.length + v.newPhotos.length <= STORY_LIMITS.photos, {
    message: `A story can have up to ${STORY_LIMITS.photos} photos.`,
    path: ["newPhotos"],
  })
  .refine((v) => !v.tripStart || !v.tripEnd || v.tripEnd >= v.tripStart, {
    message: "The trip can't end before it starts.",
    path: ["tripEnd"],
  });

export type StoryInput = z.input<typeof storyInputSchema>;
export type ParsedStoryInput = z.output<typeof storyInputSchema>;
