import "server-only";

import { serverEnv } from "@/lib/env.server";
import { notConfigured, unsupported, type TravelProvider } from "./types";

/*
 * TBO (B2B travel supplier) provider: an empty stub until there is a
 * contract and API access. To go live:
 *   1. Set BOOKING_PROVIDER=tbo and TBO_API_URL, TBO_USERNAME, TBO_PASSWORD
 *      (server-only; the password is a secret).
 *   2. Implement each method against TBO's API: authenticate, map our
 *      HotelSearch to their request, and map their results to HotelOffer.
 *      Keep their prices as returned, with their currency, and never store
 *      them as content.
 *   3. createBooking should insert a `bookings` row (status 'pending') with
 *      the provider reference, using the service role on the server.
 */

const configured = () => Boolean(serverEnv.TBO_API_URL && serverEnv.TBO_USERNAME && serverEnv.TBO_PASSWORD);
const pending = <T>() =>
  configured() ? unsupported<T>("The TBO connection isn't built yet.") : notConfigured<T>("TBO isn't configured.");

export const tboProvider: TravelProvider = {
  name: "tbo",
  label: "TBO",
  // Set to configured() once the methods below are implemented.
  ready: false,
  searchHotels: async () => pending(),
  searchActivities: async () => pending(),
  searchFlights: async () => pending(),
  getPackage: async () => pending(),
  createBooking: async () => pending(),
};
