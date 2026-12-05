/**
 * The booking provider interface (spec §11). Every supplier (the demo
 * provider today, TBO or an affiliate partner later) implements the same
 * five calls, and the UI only ever talks to this interface, so going live
 * is a matter of configuration (BOOKING_PROVIDER) rather than new pages.
 *
 * Prices are whatever the provider returns at that moment, never stored as
 * content and never shown without the provider's name next to them.
 */

export type ProviderName = "mock" | "tbo" | "affiliate" | "none";

export interface Money {
  amount: number;
  currency: "INR";
}

export interface HotelSearch {
  /** Place slug from the content index, e.g. "havelock-island". */
  place: string;
  placeName: string;
  /** ISO dates, check-out after check-in. */
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  rooms: number;
}

export interface HotelOffer {
  id: string;
  name: string;
  area: string | null;
  stars: number | null;
  imageUrl: string | null;
  /** Null when the provider only gives prices on its own site. */
  pricePerNight: Money | null;
  total: Money | null;
  refundable: boolean | null;
  /** Where "Check prices" / "Book" sends the traveller (the provider's page). */
  url: string | null;
  /** Demo data from the mock provider: never real, never shown in production. */
  demo: boolean;
}

export interface ActivitySearch {
  place: string;
  placeName: string;
  date: string | null;
  adults: number;
  children: number;
}

export interface ActivityOffer {
  id: string;
  name: string;
  durationMinutes: number | null;
  price: Money | null;
  url: string | null;
  demo: boolean;
}

export interface FlightSearch {
  /** IATA codes, e.g. "MAA" to "IXZ" (Port Blair). */
  from: string;
  to: string;
  date: string;
  adults: number;
  children: number;
}

export interface FlightOffer {
  id: string;
  airline: string;
  departAt: string;
  arriveAt: string;
  stops: number;
  price: Money | null;
  url: string | null;
  demo: boolean;
}

export interface PackageDetails {
  id: string;
  title: string;
  nights: number;
  price: Money | null;
  inclusions: string[];
  url: string | null;
  demo: boolean;
}

export interface BookingRequest {
  kind: "hotel" | "activity" | "flight" | "package";
  offerId: string;
  leadId: string | null;
  contact: { name: string; email: string; phone: string | null };
}

export interface BookingConfirmation {
  status: "pending" | "confirmed";
  reference: string | null;
  /** Some providers finish the booking (and payment) on their own site. */
  redirectUrl: string | null;
}

export type ProviderErrorReason = "not_configured" | "unsupported" | "unavailable" | "invalid";

export type ProviderResult<T> = { ok: true; data: T } | { ok: false; reason: ProviderErrorReason; message: string };

export interface TravelProvider {
  readonly name: ProviderName;
  /** Shown next to every price: "Prices from <label>". */
  readonly label: string;
  /** True when searches can return results; price buttons are hidden otherwise. */
  readonly ready: boolean;
  searchHotels(query: HotelSearch): Promise<ProviderResult<HotelOffer[]>>;
  searchActivities(query: ActivitySearch): Promise<ProviderResult<ActivityOffer[]>>;
  searchFlights(query: FlightSearch): Promise<ProviderResult<FlightOffer[]>>;
  getPackage(id: string): Promise<ProviderResult<PackageDetails>>;
  createBooking(request: BookingRequest): Promise<ProviderResult<BookingConfirmation>>;
}

export const unsupported = <T>(message: string): ProviderResult<T> => ({ ok: false, reason: "unsupported", message });
export const notConfigured = <T>(message: string): ProviderResult<T> => ({ ok: false, reason: "not_configured", message });
