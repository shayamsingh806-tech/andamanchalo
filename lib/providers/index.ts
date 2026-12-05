import "server-only";

import { isProductionDeploy, serverEnv } from "@/lib/env.server";
import { affiliateProvider } from "./affiliate";
import { mockProvider } from "./mock";
import { tboProvider } from "./tbo";
import { notConfigured, type TravelProvider } from "./types";

export type * from "./types";

/** Used on the live site while BOOKING_PROVIDER is still "mock": demo data is never shown to travellers. */
const noProvider: TravelProvider = {
  name: "none",
  label: "",
  ready: false,
  searchHotels: async () => notConfigured("No booking provider is configured."),
  searchActivities: async () => notConfigured("No booking provider is configured."),
  searchFlights: async () => notConfigured("No booking provider is configured."),
  getPackage: async () => notConfigured("No booking provider is configured."),
  createBooking: async () => notConfigured("No booking provider is configured."),
};

/** The configured provider (BOOKING_PROVIDER). */
export function getProvider(): TravelProvider {
  switch (serverEnv.BOOKING_PROVIDER) {
    case "tbo":
      return tboProvider;
    case "affiliate":
      return affiliateProvider;
    default:
      return isProductionDeploy ? noProvider : mockProvider;
  }
}

/**
 * Whether price checks should appear at all. The stubs are not ready, so
 * the buttons stay hidden until a real provider works; travellers still get
 * the quote and WhatsApp options.
 */
export function pricesEnabled(): boolean {
  return getProvider().ready;
}
