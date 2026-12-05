/**
 * The builder's working copy in localStorage, so guests can plan without an
 * account and nothing is lost on reload or while logging in to save.
 */
import { z } from "zod";
import { GENERATED_BY, tripInputsSchema, tripPlanSchema, uuidString, type TripInputs, type TripPlan } from "./schema";

const DRAFT_KEY = "andaman-chalo:itinerary-draft:v1";

const draftSchema = z.object({
  inputs: tripInputsSchema,
  plan: tripPlanSchema.nullable(),
  generatedBy: z.enum(GENERATED_BY).nullable(),
  templateId: uuidString.nullable(),
  /** The saved trip this draft edits, when it has been saved. */
  tripId: uuidString.nullable(),
  shareId: z.string().regex(/^[A-Za-z0-9_-]{16}$/).nullable(),
  /** The plan changed since it was last saved. */
  dirty: z.boolean(),
  notices: z.array(z.string().max(500)).max(50),
});

export type Draft = z.infer<typeof draftSchema>;

export function readDraft(): Draft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = draftSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeDraft(draft: Draft): void {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage full or blocked (private mode): the builder still works for this visit.
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}

/** A draft holding a copy of someone's shared trip (the "Customise this trip" button). */
export function draftFromShared(inputs: TripInputs, plan: TripPlan): Draft {
  return { inputs, plan, generatedBy: "manual", templateId: null, tripId: null, shareId: null, dirty: true, notices: [] };
}
