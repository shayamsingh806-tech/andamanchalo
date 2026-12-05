/**
 * Trip inputs and the saved plan (trips.inputs / trips.plan, plan_version 1).
 *
 * Shared by the browser (wizard, editor, localStorage drafts) and the server
 * (generation, save, PDF, quote), so every boundary validates the same shape.
 *
 * Plan items use snake_case ids (poi_id, transfer_route_id) because the
 * database trigger private.trips_before_write() reads plan.days[].items[].poi_id
 * to fill trips.poi_ids.
 */
import { z } from "zod";

export const MAX_TRIP_DAYS = 21;
export const MAX_ITEMS_PER_DAY = 12;
export const MAX_PLACES = 10;

export const DAY_SLOTS = ["morning", "afternoon", "evening"] as const;
export const TRAVELLER_TYPES = ["solo", "couple", "honeymoon", "family", "friends", "group"] as const;
export const BUDGET_LEVELS = ["budget", "mid", "luxury"] as const;
export const PACES = ["relaxed", "balanced", "packed"] as const;
export const INTERESTS = [
  "beaches",
  "scuba_snorkelling",
  "adventure",
  "history",
  "nature",
  "food",
  "photography",
  "relaxation",
] as const;
export const SPECIAL_NEEDS = ["non_swimmer", "elderly", "kids", "mobility"] as const;
export const GENERATED_BY = ["ai", "greedy", "manual", "template"] as const;

export type DaySlot = (typeof DAY_SLOTS)[number];
export type TravellerType = (typeof TRAVELLER_TYPES)[number];
export type BudgetLevel = (typeof BUDGET_LEVELS)[number];
export type Pace = (typeof PACES)[number];
export type Interest = (typeof INTERESTS)[number];
export type SpecialNeed = (typeof SPECIAL_NEEDS)[number];
export type GeneratedBy = (typeof GENERATED_BY)[number];

export const INTEREST_LABELS: Record<Interest, string> = {
  beaches: "Beaches",
  scuba_snorkelling: "Scuba & snorkelling",
  adventure: "Adventure",
  history: "History",
  nature: "Nature",
  food: "Food",
  photography: "Photography",
  relaxation: "Relaxation",
};

export const NEED_LABELS: Record<SpecialNeed, string> = {
  non_swimmer: "Non-swimmer in the group",
  elderly: "Older travellers",
  kids: "Young children",
  mobility: "Limited mobility",
};

export const TRAVELLER_LABELS: Record<TravellerType, string> = {
  solo: "Solo",
  couple: "Couple",
  honeymoon: "Honeymoon",
  family: "Family",
  friends: "Friends",
  group: "Group",
};

export const BUDGET_LABELS: Record<BudgetLevel, string> = { budget: "Budget", mid: "Mid-range", luxury: "Luxury" };

export const PACE_LABELS: Record<Pace, string> = { relaxed: "Relaxed", balanced: "Balanced", packed: "Packed" };

export const SLOT_LABELS: Record<DaySlot, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };

/** Any UUID version (the database uses gen_random_uuid, seeds may not). */
export const uuidString = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), {
    message: "Invalid date",
  });

export const tripInputsSchema = z
  .object({
    placeIds: z.array(uuidString).min(1).max(MAX_PLACES),
    /** First day of the trip (YYYY-MM-DD), when known. */
    startDate: isoDate.nullable(),
    /** Month of travel (1–12) when there is no exact date. */
    month: z.number().int().min(1).max(12).nullable(),
    days: z.number().int().min(1).max(MAX_TRIP_DAYS),
    adults: z.number().int().min(1).max(30),
    children: z.number().int().min(0).max(30),
    travellerType: z.enum(TRAVELLER_TYPES),
    budgetLevel: z.enum(BUDGET_LEVELS).nullable(),
    /** Total trip budget in rupees, if the traveller gave one. */
    budgetInr: z.number().int().min(0).max(100_000_000).nullable(),
    interests: z.array(z.enum(INTERESTS)).max(INTERESTS.length),
    pace: z.enum(PACES),
    needs: z.array(z.enum(SPECIAL_NEEDS)).max(SPECIAL_NEEDS.length),
    /** What the traveller typed into search, when they came from there. */
    query: z.string().max(300).optional(),
  })
  .strict();

export type TripInputs = z.infer<typeof tripInputsSchema>;

/** Short id for drag-and-drop keys (not a database id). */
export const itemIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,24}$/);

const itemBase = {
  id: itemIdSchema,
  slot: z.enum(DAY_SLOTS),
  /** The traveller's own note, or a short planning note from the generator. */
  notes: z.string().max(500).optional(),
  /*
   * Snapshot written by the engine before saving, so shared links, PDFs and
   * quotes show the plan as it was. The editor always recomputes these.
   */
  start_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  duration_min: z.number().int().min(0).max(24 * 60).nullable().optional(),
  travel_min_from_prev: z.number().int().min(0).max(24 * 60).nullable().optional(),
};

export const planItemSchema = z.discriminatedUnion("type", [
  z.object({ ...itemBase, type: z.literal("poi"), poi_id: uuidString, title: z.string().max(160).optional() }),
  z.object({
    ...itemBase,
    type: z.literal("transfer"),
    transfer_route_id: uuidString,
    title: z.string().max(160).optional(),
  }),
  z.object({ ...itemBase, type: z.literal("custom"), title: z.string().trim().min(1).max(120) }),
]);

export type PlanItem = z.infer<typeof planItemSchema>;
export type PoiItem = Extract<PlanItem, { type: "poi" }>;
export type TransferItem = Extract<PlanItem, { type: "transfer" }>;

export const planDaySchema = z.object({
  id: itemIdSchema,
  items: z.array(planItemSchema).max(MAX_ITEMS_PER_DAY),
  note: z.string().max(500).optional(),
});

export type PlanDay = z.infer<typeof planDaySchema>;

export const tripPlanSchema = z.object({
  v: z.literal(1),
  title: z.string().trim().min(1).max(120),
  /** Where the trip starts and should end (the arrival point). */
  start_place_id: uuidString.nullable(),
  days: z.array(planDaySchema).min(1).max(MAX_TRIP_DAYS),
  /** A one-paragraph overview from the generator. */
  summary: z.string().max(400).optional(),
});

export type TripPlan = z.infer<typeof tripPlanSchema>;

/** A random short id for new items and days (not security-sensitive). */
export function newId(): string {
  const bytes = new Uint8Array(9);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"[b & 63]).join("");
}

export const emptyDay = (): PlanDay => ({ id: newId(), items: [] });

/** Defaults for a new trip, before the wizard. */
export function defaultInputs(placeIds: string[] = []): TripInputs {
  return {
    placeIds,
    startDate: null,
    month: null,
    days: 5,
    adults: 2,
    children: 0,
    travellerType: "couple",
    budgetLevel: "mid",
    budgetInr: null,
    interests: [],
    pace: "balanced",
    needs: [],
  };
}

/** The trip's date for day `index` (0-based), when a start date is set. */
export function dayDate(inputs: Pick<TripInputs, "startDate">, index: number): Date | null {
  if (!inputs.startDate) return null;
  const date = new Date(`${inputs.startDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + index);
  return date;
}

/** Month of travel (1–12) from the start date or the chosen month. */
export function travelMonth(inputs: Pick<TripInputs, "startDate" | "month">): number | null {
  if (inputs.startDate) return Number(inputs.startDate.slice(5, 7));
  return inputs.month;
}
