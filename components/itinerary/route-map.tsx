"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import { publicEnv } from "@/lib/env";
import { DAY_COLOURS } from "./route-map-colours";

/**
 * Leaflet map of the plan's stops: numbered pins per day joined in visiting
 * order. Loaded only in the browser (next/dynamic, ssr: false) because
 * Leaflet touches `window` when imported. Only stops with verified
 * coordinates are passed in; the parent shows an empty state otherwise.
 */

export interface MapPoint {
  lat: number;
  lng: number;
  label: string;
  /** Number shown on the pin (order within the day). */
  pin: number;
  dayIndex: number;
}


const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default function RouteMap({ points, className }: { points: MapPoint[]; className?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current, { scrollWheelZoom: false, attributionControl: true });
    L.tileLayer(publicEnv.NEXT_PUBLIC_MAP_TILE_URL, {
      attribution: escapeHtml(publicEnv.NEXT_PUBLIC_MAP_ATTRIBUTION),
      maxZoom: 18,
    }).addTo(instance);
    // A wide view of the islands until the stops are drawn.
    instance.setView([11.9, 92.8], 8);
    map.current = instance;
    layer.current = L.layerGroup().addTo(instance);
    return () => {
      instance.remove();
      map.current = null;
      layer.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    const group = layer.current;
    if (!instance || !group) return;
    group.clearLayers();
    if (points.length === 0) return;

    const byDay = new Map<number, MapPoint[]>();
    for (const p of points) byDay.set(p.dayIndex, [...(byDay.get(p.dayIndex) ?? []), p]);
    for (const [dayIndex, dayPoints] of byDay) {
      const colour = DAY_COLOURS[dayIndex % DAY_COLOURS.length]!;
      const sorted = [...dayPoints].sort((a, b) => a.pin - b.pin);
      if (sorted.length > 1) {
        L.polyline(
          sorted.map((p) => [p.lat, p.lng] as [number, number]),
          { color: colour, weight: 3, opacity: 0.7, dashArray: "6 6" },
        ).addTo(group);
      }
      for (const p of sorted) {
        const icon = L.divIcon({
          className: "",
          html: `<span style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:9999px;background:${colour};color:#fff;font:600 12px/1 system-ui,sans-serif;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.35)">${p.pin}</span>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        L.marker([p.lat, p.lng], { icon, title: p.label, alt: p.label, keyboard: true })
          .bindPopup(`<strong>Day ${dayIndex + 1}, stop ${p.pin}</strong><br>${escapeHtml(p.label)}`)
          .addTo(group);
      }
    }
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number]));
    instance.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
  }, [points]);

  return <div ref={container} className={className} role="region" aria-label="Map of the stops in your plan" />;
}
