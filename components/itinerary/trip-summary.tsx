"use client";

import { Clock, IndianRupee, MapPinned, TriangleAlert } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { ScheduledTrip } from "@/lib/itinerary/engine";
import { cn } from "cn";
import { costLabel, formatInr, formatMinutes } from "./labels";
import type { MapPoint } from "./route-map";

// Leaflet reads `window` when imported, so the map loads only in the browser.
const RouteMap = dynamic(() => import("./route-map"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-xl bg-muted/60" aria-hidden />,
});

export function TripSummary({ scheduled, dayCount }: { scheduled: ScheduledTrip; dayCount: number }) {
  const [mapDay, setMapDay] = useState<number | "all">("all");

  const points = useMemo<MapPoint[]>(
    () =>
      scheduled.days.flatMap((d) =>
        mapDay !== "all" && d.index !== mapDay
          ? []
          : d.items
              .filter((s) => s.lat != null && s.lng != null && s.pin != null)
              .map((s) => ({ lat: s.lat!, lng: s.lng!, label: s.name, pin: s.pin!, dayIndex: d.index })),
      ),
    [scheduled, mapDay],
  );
  const totalStops = scheduled.days.reduce((n, d) => n + d.stops, 0);
  const cost = costLabel(scheduled.cost);
  const serious = scheduled.warnings.filter((w) => w.level !== "info");
  const tips = scheduled.warnings.filter((w) => w.level === "info");

  return (
    <div className="space-y-4">
      <section aria-labelledby="map-title" className="rounded-2xl border bg-white p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 id="map-title" className="flex items-center gap-1.5 text-base font-bold">
            <MapPinned className="size-4 text-lagoon-700" aria-hidden /> Map
          </h2>
          <label className="text-sm">
            <span className="sr-only">Show on the map</span>
            <select
              value={mapDay}
              onChange={(e) => setMapDay(e.target.value === "all" ? "all" : Number(e.target.value))}
              className="h-8 rounded-lg border bg-white px-2 text-sm"
            >
              <option value="all">All days</option>
              {Array.from({ length: dayCount }, (_, i) => (
                <option key={i} value={i}>
                  Day {i + 1}
                </option>
              ))}
            </select>
          </label>
        </div>
        {points.length > 0 ? (
          <RouteMap points={points} className="h-64 overflow-hidden rounded-xl" />
        ) : (
          <p className="rounded-xl bg-sand px-3 py-6 text-center text-sm text-muted-foreground">
            {totalStops === 0
              ? "Add stops to see them on the map."
              : "We're still verifying the exact locations of these stops, so they aren't on the map yet."}
          </p>
        )}
      </section>

      <section aria-labelledby="totals-title" className="rounded-2xl border bg-white p-4">
        <h2 id="totals-title" className="text-base font-bold">
          Trip at a glance
        </h2>
        <dl className="mt-3 space-y-3 text-sm">
          <div className="flex gap-2">
            <dt className="sr-only">Cost</dt>
            <IndianRupee className="mt-0.5 size-4 shrink-0 text-lagoon-700" aria-hidden />
            <dd>
              {cost ? (
                <>
                  <span className="font-semibold">{cost}</span> in verified entry fees and fares
                  {scheduled.travellers > 1 ? (
                    <span className="text-muted-foreground">
                      {" "}
                      (about {formatInr(scheduled.cost.min * scheduled.travellers)}
                      {scheduled.cost.max !== scheduled.cost.min ? `–${formatInr(scheduled.cost.max * scheduled.travellers)}` : ""} for {scheduled.travellers} people)
                    </span>
                  ) : null}
                  {scheduled.cost.unpriced > 0 ? (
                    <span className="block text-muted-foreground">{scheduled.cost.unpriced} more without a verified price yet.</span>
                  ) : null}
                </>
              ) : (
                <span className="text-muted-foreground">We don&apos;t have verified prices for these stops yet.</span>
              )}
              <span className="block text-xs text-muted-foreground">Stays, meals and local transport aren&apos;t included.</span>
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="sr-only">Travel time</dt>
            <Clock className="mt-0.5 size-4 shrink-0 text-lagoon-700" aria-hidden />
            <dd>
              About <span className="font-semibold">{formatMinutes(scheduled.transferMin + scheduled.travelMin)}</span> getting around
              <span className="block text-xs text-muted-foreground">
                {formatMinutes(scheduled.transferMin)} on ferries and transfers (including check-in), {formatMinutes(scheduled.travelMin)} between
                stops. Unverified crossings use planning estimates.
              </span>
            </dd>
          </div>
        </dl>
      </section>

      {serious.length + tips.length > 0 ? (
        <section aria-labelledby="checks-title" className="rounded-2xl border bg-white p-4">
          <h2 id="checks-title" className="flex items-center gap-1.5 text-base font-bold">
            <TriangleAlert className="size-4 text-amber-600" aria-hidden /> Things to check
          </h2>
          <ul className="mt-2 space-y-1.5 text-sm">
            {[...serious, ...tips].slice(0, 30).map((w, i) => (
              <li key={`${w.code}-${w.dayIndex}-${i}`} className="flex gap-2">
                <span
                  className={cn(
                    "mt-1.5 size-2 shrink-0 rounded-full",
                    w.level === "danger" ? "bg-destructive" : w.level === "warn" ? "bg-amber-500" : "bg-muted-foreground/40",
                  )}
                  aria-hidden
                />
                <span>
                  <span className="sr-only">{w.level === "danger" ? "Important: " : w.level === "warn" ? "Check: " : "Tip: "}</span>
                  {w.dayIndex != null ? (
                    <a href={`#day-${w.dayIndex + 1}`} className="hover:underline">
                      {w.message}
                    </a>
                  ) : (
                    w.message
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
