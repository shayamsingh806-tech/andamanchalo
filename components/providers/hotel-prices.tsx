import { pricesEnabled } from "@/lib/providers";
import { routes } from "@/lib/routes";
import { CheckPrices } from "./check-prices";

/** The place page's price check, present only when a booking provider is ready. */
export function HotelPrices({ place, placeName }: { place: string; placeName: string }) {
  if (!pricesEnabled()) return null;
  return <CheckPrices place={place} placeName={placeName} quoteHref={`${routes.itineraryBuilder}?place=${place}`} />;
}
