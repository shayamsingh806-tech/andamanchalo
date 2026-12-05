import { describe, expect, it } from "vitest";
import { mockProvider } from "@/lib/providers/mock";
import { hotelQuerySchema, todayIst } from "@/lib/providers/query";

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe("booking providers", () => {
  const today = todayIst();
  // What the price check sends; the provider also gets the place's name.
  const search = { place: "neil-island", checkIn: addDays(today, 10), checkOut: addDays(today, 12), adults: 2, children: 0, rooms: 1 };
  const query = { ...search, placeName: "Neil Island" };

  it("the mock provider returns labelled demo data, the same every time", async () => {
    const a = await mockProvider.searchHotels(query);
    const b = await mockProvider.searchHotels(query);
    expect(a).toEqual(b);
    if (!a.ok) throw new Error("expected offers");
    expect(a.data.length).toBeGreaterThan(0);
    for (const o of a.data) {
      expect(o.demo).toBe(true);
      expect(o.name).toMatch(/^Demo /);
      expect(o.total?.amount).toBe((o.pricePerNight?.amount ?? 0) * 2);
    }
    expect((await mockProvider.createBooking({ kind: "hotel", offerId: "x", leadId: null, contact: { name: "A", email: "a@b.co", phone: null } })).ok).toBe(false);
  });

  it("validates price-check searches", () => {
    const q = search;
    expect(hotelQuerySchema.safeParse(q).success).toBe(true);
    expect(hotelQuerySchema.safeParse({ ...q, checkIn: addDays(today, -1) }).success).toBe(false);
    expect(hotelQuerySchema.safeParse({ ...q, checkOut: q.checkIn }).success).toBe(false);
    expect(hotelQuerySchema.safeParse({ ...q, checkOut: addDays(q.checkIn, 31) }).success).toBe(false);
    expect(hotelQuerySchema.safeParse({ ...q, adults: 1, rooms: 2 }).success).toBe(false);
    expect(hotelQuerySchema.safeParse({ ...q, place: "../etc" }).success).toBe(false);
    expect(hotelQuerySchema.safeParse({ ...q, extra: "x" }).success).toBe(false);
  });
});
