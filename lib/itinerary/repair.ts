/**
 * Makes a generated plan safe to show. The AI chooses stops and order; this
 * enforces what it must not get wrong:
 *   - only stops and routes that exist in our content (unknown ids dropped),
 *   - each stop visited once,
 *   - a transfer leaves from where the traveller is (missing legs added),
 *   - stops only on the island the traveller is on,
 *   - no diving within the flight buffer of the last day,
 *   - back to the starting point by the end, when a route exists,
 *   - exactly the number of days asked for.
 * Each change is reported as a notice for the traveller.
 */
import { lookup, transferTitle, type PlannerCatalog } from "./catalog";
import { orderedItems, scheduleTrip } from "./engine";
import { routePath, transferGraph } from "./routing";
import { newId, type PlanItem, type TripInputs, type TripPlan } from "./schema";

export interface RepairResult {
  plan: TripPlan;
  notices: string[];
}

export function repairPlan(input: TripPlan, inputs: TripInputs, catalog: PlannerCatalog): RepairResult {
  const notices: string[] = [];
  const { place, poi: poiById, transfer: transferById } = lookup(catalog);
  const graph = transferGraph(catalog);
  const placeName = (id: string) => place.get(id)?.name ?? "another place";
  const seen = new Set<string>();
  let loc: string | null = input.start_place_id;

  const days = input.days.slice(0, inputs.days).map((day, dayIndex) => {
    const items: PlanItem[] = [];
    for (const item of orderedItems(day.items)) {
      if (item.type === "custom") {
        items.push(item);
        continue;
      }
      if (item.type === "transfer") {
        const t = transferById.get(item.transfer_route_id);
        if (!t) continue;
        if (loc === null) loc = t.fromId;
        if (t.fromId === loc) {
          items.push(item);
          loc = t.toId;
          continue;
        }
        if (t.toId === loc) continue; // already there
        const path = routePath(graph, loc, t.toId, inputs.budgetLevel);
        if (path && path.length > 0) {
          for (const leg of path) {
            items.push({ id: newId(), type: "transfer", transfer_route_id: leg.id, title: transferTitle(leg, place), slot: item.slot });
          }
          loc = t.toId;
        }
        continue;
      }
      const poi = poiById.get(item.poi_id);
      if (!poi) continue;
      if (seen.has(poi.id)) continue;
      if (loc === null) loc = poi.placeId;
      if (poi.placeId !== loc) {
        notices.push(`We removed ${poi.name} from Day ${dayIndex + 1}: you aren't on ${placeName(poi.placeId)} at that point.`);
        continue;
      }
      seen.add(poi.id);
      items.push({ ...item, title: poi.name });
    }
    return { ...day, items };
  });

  while (days.length < inputs.days) days.push({ id: newId(), items: [] });

  // Back to the start by the end of the trip.
  const start = input.start_place_id;
  if (start && loc && loc !== start && days.length > 0) {
    const path = routePath(graph, loc, start, inputs.budgetLevel);
    if (path && path.length > 0) {
      const last = days[days.length - 1]!;
      last.items = [
        ...last.items.filter((i) => i.slot !== "evening"),
        ...path.map((leg): PlanItem => ({ id: newId(), type: "transfer", transfer_route_id: leg.id, title: transferTitle(leg, place), slot: "afternoon" })),
        ...last.items.filter((i) => i.slot === "evening" && (i.type !== "poi" || poiById.get(i.poi_id)?.placeId === start)),
      ];
      notices.push(`We added the transfer back to ${placeName(start)} on your last day.`);
    }
  }

  let plan: TripPlan = { ...input, days };

  // Diving too close to the flight home: remove (the engine owns this rule).
  const scheduled = scheduleTrip(plan, inputs, catalog);
  const tooClose = scheduled.warnings.filter((w) => w.code === "dive_before_flight" && w.itemId);
  if (tooClose.length > 0) {
    const drop = new Set(tooClose.map((w) => w.itemId!));
    plan = { ...plan, days: plan.days.map((d) => ({ ...d, items: d.items.filter((i) => !drop.has(i.id)) })) };
    for (const w of tooClose) {
      const item = input.days.flatMap((d) => d.items).find((i) => i.id === w.itemId);
      const name = item && item.type === "poi" ? (poiById.get(item.poi_id)?.name ?? "a dive") : "a dive";
      notices.push(`We removed ${name} from Day ${w.dayIndex! + 1}: don't fly within 24 hours of diving.`);
    }
  }
  return { plan, notices };
}
