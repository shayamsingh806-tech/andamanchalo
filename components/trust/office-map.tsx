"use client";

import dynamic from "next/dynamic";

/*
 * The office on a map (contact page). Leaflet only runs in the browser, so
 * the map loads after the page; the address above it is the real content.
 */
const RouteMap = dynamic(() => import("@/components/itinerary/route-map"), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse rounded-xl bg-muted" aria-hidden />,
});

export function OfficeMap({ lat, lng, label }: { lat: number; lng: number; label: string }) {
  return <RouteMap points={[{ lat, lng, label, pin: 1, dayIndex: 0 }]} className="h-64 w-full rounded-xl border" />;
}
