/* eslint-disable @next/next/no-img-element -- provider images come from the supplier's CDN, outside next/image's allow-list */
import { Star } from "lucide-react";
import type { HotelOffer } from "@/lib/providers/types";

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** One hotel from the booking provider. Prices always say where they come from. */
export function HotelCard({ offer, source, fallbackHref }: { offer: HotelOffer; source: string; fallbackHref: string }) {
  return (
    <article className="flex gap-3 rounded-xl border bg-white p-3">
      {offer.imageUrl ? <img src={offer.imageUrl} alt="" className="size-20 shrink-0 rounded-lg object-cover" loading="lazy" /> : null}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{offer.name}</h3>
          {offer.demo ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">Demo data</span> : null}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {offer.stars ? (
            <span className="inline-flex items-center gap-0.5" aria-label={`${offer.stars} star`}>
              {Array.from({ length: offer.stars }, (_, i) => (
                <Star key={i} className="size-3 fill-current" aria-hidden />
              ))}
            </span>
          ) : null}
          {offer.area ? <span>{offer.area}</span> : null}
          {offer.refundable === true ? <span>Free cancellation</span> : offer.refundable === false ? <span>Non-refundable</span> : null}
        </p>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <p className="text-sm">
            {offer.pricePerNight ? (
              <>
                <span className="text-lg font-bold">{inr.format(offer.pricePerNight.amount)}</span> / night
                {offer.total ? <span className="block text-xs text-muted-foreground">{inr.format(offer.total.amount)} in total, from {source}</span> : null}
              </>
            ) : (
              <span className="text-muted-foreground">Prices on {source}</span>
            )}
          </p>
          <a
            href={offer.url ?? fallbackHref}
            {...(offer.url ? { target: "_blank", rel: "noopener sponsored" } : {})}
            className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-lagoon-700"
          >
            {offer.url ? "Check prices" : "Ask us to book"}
          </a>
        </div>
      </div>
    </article>
  );
}
