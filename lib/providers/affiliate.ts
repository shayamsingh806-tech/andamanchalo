import { notConfigured, type TravelProvider } from "./types";

/*
 * Affiliate deep-link provider: an empty stub. When a partner programme is
 * chosen, searches return one offer per search whose `url` is the partner's
 * results page for the same place, dates and party (with our affiliate ID),
 * and `pricePerNight` is null unless the partner's API returns live prices.
 * Booking happens on the partner's site, so createBooking only returns a
 * redirectUrl. Add the partner's settings to lib/env.server.ts when it is
 * chosen (choosing one may need your OK if it has fees).
 */

const pending = <T>() => notConfigured<T>("No affiliate partner is configured.");

export const affiliateProvider: TravelProvider = {
  name: "affiliate",
  label: "our travel partner",
  ready: false,
  searchHotels: async () => pending(),
  searchActivities: async () => pending(),
  searchFlights: async () => pending(),
  getPackage: async () => pending(),
  createBooking: async () => pending(),
};
