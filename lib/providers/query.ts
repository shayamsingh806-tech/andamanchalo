import { z } from "zod";

/** Search inputs for the price-check API, validated on the server (and shared with the form). */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-15.");
const DAY = 86_400_000;

/** Today in India, as an ISO date (the islands' time zone). */
export const todayIst = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

export const MAX_NIGHTS = 30;

export const hotelQuerySchema = z
  .object({
    place: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
    checkIn: isoDate,
    checkOut: isoDate,
    adults: z.coerce.number().int().min(1).max(30).default(2),
    children: z.coerce.number().int().min(0).max(30).default(0),
    rooms: z.coerce.number().int().min(1).max(10).default(1),
  })
  .strict()
  .refine((q) => q.checkIn >= todayIst(), { message: "Check-in can't be in the past.", path: ["checkIn"] })
  .refine((q) => Date.parse(q.checkIn) - Date.parse(todayIst()) <= 365 * DAY, { message: "Choose dates within the next year.", path: ["checkIn"] })
  .refine((q) => q.checkOut > q.checkIn, { message: "Check-out must be after check-in.", path: ["checkOut"] })
  .refine((q) => Date.parse(q.checkOut) - Date.parse(q.checkIn) <= MAX_NIGHTS * DAY, { message: `At most ${MAX_NIGHTS} nights.`, path: ["checkOut"] })
  .refine((q) => q.rooms <= q.adults, { message: "Each room needs an adult.", path: ["rooms"] });

export type HotelQuery = z.infer<typeof hotelQuerySchema>;
