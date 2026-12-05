import type { ActivityOffer, FlightOffer, HotelOffer, HotelSearch, ProviderResult, TravelProvider } from "./types";
import { unsupported } from "./types";

/*
 * The demo provider: made-up hotels and activities so the UI can be built
 * and tested before a real supplier is connected. Every name says "Demo",
 * every offer has demo: true, and the provider is switched off on the live
 * production site (lib/providers/index.ts). Nothing here is a real price.
 */

/** Small deterministic hash, so the same search always shows the same demo results. */
function seed(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

const nightsBetween = (a: string, b: string) => Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000));

const delay = () => new Promise((r) => setTimeout(r, 150));

export const mockProvider: TravelProvider = {
  name: "mock",
  label: "demo data",
  ready: true,

  async searchHotels(q: HotelSearch): Promise<ProviderResult<HotelOffer[]>> {
    await delay();
    const s = seed(q.place);
    const nights = nightsBetween(q.checkIn, q.checkOut);
    const tiers = [
      { name: "Demo Budget Stay", stars: 2, base: 2000 },
      { name: "Demo Garden Resort", stars: 3, base: 5000 },
      { name: "Demo Beach Resort", stars: 4, base: 11000 },
    ];
    return {
      ok: true,
      data: tiers.map((t, i) => {
        // Round demo numbers that vary by place and party size; clearly not quotes.
        const perNight = Math.round((t.base * (1 + ((s >> (i * 4)) % 5) / 10) * q.rooms) / 500) * 500;
        return {
          id: `mock-${q.place}-${i}`,
          name: `${t.name} (${q.placeName})`,
          area: null,
          stars: t.stars,
          imageUrl: null,
          pricePerNight: { amount: perNight, currency: "INR" },
          total: { amount: perNight * nights, currency: "INR" },
          refundable: i !== 0,
          url: null,
          demo: true,
        };
      }),
    };
  },

  async searchActivities(q): Promise<ProviderResult<ActivityOffer[]>> {
    await delay();
    return {
      ok: true,
      data: [
        { id: `mock-act-${q.place}-0`, name: `Demo snorkelling trip (${q.placeName})`, durationMinutes: 180, price: { amount: 2500, currency: "INR" }, url: null, demo: true },
        { id: `mock-act-${q.place}-1`, name: `Demo island tour (${q.placeName})`, durationMinutes: 300, price: { amount: 3500, currency: "INR" }, url: null, demo: true },
      ],
    };
  },

  async searchFlights(q): Promise<ProviderResult<FlightOffer[]>> {
    await delay();
    return {
      ok: true,
      data: [
        {
          id: `mock-fl-${q.from}-${q.to}-${q.date}`,
          airline: "Demo Air",
          departAt: `${q.date}T06:00:00+05:30`,
          arriveAt: `${q.date}T08:15:00+05:30`,
          stops: 0,
          price: { amount: 6000 * (q.adults + q.children), currency: "INR" },
          url: null,
          demo: true,
        },
      ],
    };
  },

  async getPackage() {
    return unsupported("The demo provider has no packages.");
  },

  async createBooking() {
    // Demo searches can't be booked: the site's quote request is the way to book for now.
    return unsupported("Demo results can't be booked. Use the quote request instead.");
  },
};
