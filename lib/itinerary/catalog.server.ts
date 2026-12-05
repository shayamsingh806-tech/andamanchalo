import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { verifiedPart } from "@/lib/content/todo";
import { CONTENT_TAG } from "@/lib/data/tags";
import { getContentIndex } from "@/lib/data/content-index";
import type { Database } from "@/lib/supabase/database.types";
import { getStaticSupabase } from "@/lib/supabase/static";
import { emptyCatalog, parseOpeningHours, type PlannerCatalog, type PlannerTemplate } from "./catalog";
import type { DaySlot } from "./schema";

/**
 * Everything the builder may plan with, from published content: places,
 * attractions and activities with their planning fields, transfer routes and
 * sample itineraries. Cached like the content pages and invalidated on
 * publish (CONTENT_TAG). Uses the anon client, so RLS limits it to
 * published rows.
 */
export async function getPlannerCatalog(): Promise<PlannerCatalog> {
  "use cache";
  cacheTag(CONTENT_TAG);
  cacheLife("days");
  return loadPlannerCatalog(getStaticSupabase());
}

export async function loadPlannerCatalog(supabase: SupabaseClient<Database> | null): Promise<PlannerCatalog> {
  if (!supabase) return emptyCatalog();
  const index = await getContentIndex();
  const placeEntries = index.destinations.filter((d) => d.kind === "place");
  const placeIds = new Set(placeEntries.map((d) => d.id));
  const poiEntries = new Map(index.pois.filter((p) => placeIds.has(p.destinationId)).map((p) => [p.id, p]));

  const [places, pois, transfers, templates] = await Promise.all([
    supabase.from("destinations").select("id, travel_speed_kmph").eq("kind", "place"),
    supabase
      .from("pois")
      .select(
        "id, area, best_time_of_day, best_months, opening_hours, closed_weekdays, requires_booking, permit_required, requires_swimming, min_age, kid_friendly, elderly_friendly, mobility_friendly, flight_buffer_hours",
      ),
    supabase
      .from("transfer_routes")
      .select("id, mode, from_destination_id, to_destination_id, duration_min_minutes, duration_max_minutes, price_min_inr, price_max_inr, buffer_minutes, verified_at, needs_verification"),
    supabase
      .from("itinerary_templates")
      .select("id, slug, title, days, itinerary_template_items(day, slot, position, poi_id, transfer_route_id, custom_title, notes)")
      .order("days"),
  ]);
  for (const [what, res] of [["places", places], ["pois", pois], ["transfers", transfers], ["templates", templates]] as const) {
    if (res.error) throw new Error(`Planner catalog: could not load ${what}: ${res.error.message}`);
  }

  const speed = new Map((places.data ?? []).map((p) => [p.id, p.travel_speed_kmph == null ? null : Number(p.travel_speed_kmph)]));
  const detail = new Map((pois.data ?? []).map((p) => [p.id, p]));
  const slotOrder: Record<DaySlot, number> = { morning: 0, afternoon: 1, evening: 2 };

  return {
    places: placeEntries
      .map((d) => ({
        id: d.id,
        slug: d.slug,
        name: d.name,
        label: d.label,
        url: d.url,
        lat: d.lat,
        lng: d.lng,
        speedKmph: speed.get(d.id) ?? null,
        sortOrder: d.sortOrder,
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    pois: [...poiEntries.values()]
      .map((p) => {
        const d = detail.get(p.id);
        return {
          id: p.id,
          name: p.name,
          url: p.url,
          kind: p.kind,
          category: p.category,
          placeId: p.destinationId,
          area: d?.area ? verifiedPart(d.area) : null,
          lat: p.lat,
          lng: p.lng,
          durationMin: p.durationMin,
          durationMax: p.durationMax,
          bestTimes: d?.best_time_of_day ?? [],
          bestMonths: d?.best_months ?? [],
          closedWeekdays: d?.closed_weekdays ?? [],
          openingHours: parseOpeningHours(d?.opening_hours),
          priceMin: p.priceMin,
          priceMax: p.priceMax,
          requiresBooking: d?.requires_booking ?? null,
          permitRequired: d?.permit_required ?? null,
          requiresSwimming: d?.requires_swimming ?? null,
          minAge: d?.min_age ?? null,
          kidFriendly: d?.kid_friendly ?? null,
          elderlyFriendly: d?.elderly_friendly ?? null,
          mobilityFriendly: d?.mobility_friendly ?? null,
          flightBufferHours: d?.flight_buffer_hours ?? null,
          tags: p.tags,
          summary: verifiedPart(p.summary),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
    transfers: (transfers.data ?? [])
      .filter((t) => placeIds.has(t.from_destination_id) && placeIds.has(t.to_destination_id))
      .map((t) => {
        const verified = t.verified_at != null && !t.needs_verification;
        return {
          id: t.id,
          mode: t.mode,
          fromId: t.from_destination_id,
          toId: t.to_destination_id,
          // Durations and fares are only used once an editor has verified the route.
          durationMin: verified ? t.duration_min_minutes : null,
          durationMax: verified ? t.duration_max_minutes : null,
          priceMin: verified ? t.price_min_inr : null,
          priceMax: verified ? t.price_max_inr : null,
          bufferMinutes: t.buffer_minutes,
          verified,
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id)),
    templates: (templates.data ?? []).map(
      (t): PlannerTemplate => ({
        id: t.id,
        slug: t.slug,
        title: t.title,
        days: t.days,
        items: [...t.itinerary_template_items]
          .sort((a, b) => a.day - b.day || slotOrder[a.slot] - slotOrder[b.slot] || a.position - b.position)
          .map((i) => ({
            day: i.day,
            slot: i.slot,
            poiId: i.poi_id,
            transferId: i.transfer_route_id,
            title: i.custom_title ? verifiedPart(i.custom_title) : null,
            notes: i.notes ? verifiedPart(i.notes) : null,
          })),
      }),
    ),
  };
}
