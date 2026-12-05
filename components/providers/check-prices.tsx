"use client";

import { useId, useState, useTransition } from "react";
import type { HotelOffer } from "@/lib/providers/types";
import { HotelCard } from "./hotel-card";

/*
 * "Check hotel prices" for a place: dates and travellers in, offers from the
 * booking provider out (via /api/offers/hotels). Shown only when a provider
 * is ready; without JavaScript the quote and WhatsApp links remain.
 */

export function CheckPrices({ place, placeName, quoteHref }: { place: string; placeName: string; quoteHref: string }) {
  const uid = useId();
  // Empty until chosen: the page is prerendered, so there is no "today" to default to.
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [result, setResult] = useState<{ offers: HotelOffer[]; provider: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const search = () =>
    start(async () => {
      setError(null);
      const qs = new URLSearchParams({ place, checkIn, checkOut, adults: String(adults), children: String(children), rooms: "1" });
      try {
        const res = await fetch(`/api/offers/hotels?${qs}`);
        const body = (await res.json()) as { offers?: HotelOffer[]; provider?: string; error?: string };
        if (!res.ok || !body.offers) {
          setResult(null);
          setError(body.error ?? "Prices couldn't be loaded right now.");
        } else setResult({ offers: body.offers, provider: body.provider ?? "our partner" });
      } catch {
        setError("Prices couldn't be loaded. Check your connection and try again.");
      }
    });

  const field = "w-full rounded-lg border bg-white px-3 py-2 text-sm";
  return (
    <section aria-labelledby={`${uid}-h`} className="space-y-4 rounded-2xl border bg-white p-4 sm:p-5">
      <h2 id={`${uid}-h`} className="font-heading text-xl font-semibold">
        Check hotel prices in {placeName}
      </h2>
      <form
        className="grid gap-3 sm:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <label className="space-y-1 text-sm sm:col-span-2">
          <span className="font-medium">Check-in</span>
          <input type="date" className={field} value={checkIn} required onChange={(e) => setCheckIn(e.target.value)} />
        </label>
        <label className="space-y-1 text-sm sm:col-span-2">
          <span className="font-medium">Check-out</span>
          <input type="date" className={field} value={checkOut} min={checkIn || undefined} required onChange={(e) => setCheckOut(e.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-2 sm:col-span-1 sm:grid-cols-1">
          <label className="space-y-1 text-sm">
            <span className="font-medium">Adults</span>
            <input type="number" min={1} max={30} className={field} value={adults} onChange={(e) => setAdults(Number(e.target.value))} />
          </label>
          <label className="space-y-1 text-sm sm:sr-only">
            <span className="font-medium">Children</span>
            <input type="number" min={0} max={30} className={field} value={children} onChange={(e) => setChildren(Number(e.target.value))} />
          </label>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-lagoon-700 disabled:opacity-60 sm:col-span-5 sm:justify-self-start"
        >
          {pending ? "Checking…" : "Check prices"}
        </button>
      </form>
      <div aria-live="polite" className="space-y-3">
        {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}
        {result ? (
          result.offers.length ? (
            <>
              <p className="text-xs text-muted-foreground">
                Prices from {result.provider}, for your dates. They can change until you book.
              </p>
              {result.offers.map((o) => (
                <HotelCard key={o.id} offer={o} source={result.provider} fallbackHref={quoteHref} />
              ))}
            </>
          ) : (
            <p className="text-sm">
              Nothing available for those dates.{" "}
              <a href={quoteHref} className="font-semibold text-lagoon-700 underline">
                Ask us for a quote
              </a>
              .
            </p>
          )
        ) : null}
      </div>
    </section>
  );
}
