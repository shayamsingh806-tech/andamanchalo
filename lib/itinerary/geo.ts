/**
 * Travel-time estimates between two points on the same island.
 *
 * Straight-line distance (haversine) times a road factor, at the island's
 * typical speed. These are planning estimates and the UI labels them "about";
 * they are only computed when both points have verified coordinates.
 */

const EARTH_RADIUS_KM = 6371;

/** Roads wind: a typical ratio of road distance to straight-line distance. */
export const ROAD_FACTOR = 1.3;

/** Used when an island has no editor-set travel_speed_kmph. */
export const DEFAULT_SPEED_KMPH = 25;

export interface LatLng {
  lat: number;
  lng: number;
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Estimated minutes by road, rounded up to 5 minutes, at least 5. */
export function travelMinutes(a: LatLng, b: LatLng, speedKmph: number | null | undefined): number {
  const speed = speedKmph && speedKmph > 0 ? speedKmph : DEFAULT_SPEED_KMPH;
  const minutes = ((haversineKm(a, b) * ROAD_FACTOR) / speed) * 60;
  return Math.max(5, Math.ceil(minutes / 5) * 5);
}

export const hasCoords = (p: { lat: number | null; lng: number | null }): p is { lat: number; lng: number } =>
  p.lat != null && p.lng != null;
