/**
 * Which places a trip stays in, in what order, and which transfers connect
 * them. Works only from the published transfer routes: if there is no route
 * between two places, the planner never invents one.
 */
import type { PlannerCatalog, PlannerPlace, PlannerTransfer, TransferMode } from "./catalog";
import type { BudgetLevel } from "./schema";

export interface TransferGraph {
  /** placeId -> routes leaving it */
  out: Map<string, PlannerTransfer[]>;
  /** placeId -> places it connects to, either direction */
  neighbours: Map<string, Set<string>>;
}

export function transferGraph(catalog: PlannerCatalog): TransferGraph {
  const out = new Map<string, PlannerTransfer[]>();
  const neighbours = new Map<string, Set<string>>();
  for (const t of catalog.transfers) {
    out.set(t.fromId, [...(out.get(t.fromId) ?? []), t]);
    (neighbours.get(t.fromId) ?? neighbours.set(t.fromId, new Set()).get(t.fromId)!).add(t.toId);
    (neighbours.get(t.toId) ?? neighbours.set(t.toId, new Set()).get(t.toId)!).add(t.fromId);
  }
  return { out, neighbours };
}

/** Mode preference: government ferries first on a budget, private ferries otherwise. */
function modeRank(mode: TransferMode, budget: BudgetLevel | null): number {
  const order: TransferMode[] =
    budget === "budget"
      ? ["ferry_govt", "ferry_private", "boat", "road", "flight"]
      : ["ferry_private", "ferry_govt", "boat", "road", "flight"];
  return order.indexOf(mode);
}

/** The preferred direct route from A to B, or null. */
export function directRoute(graph: TransferGraph, from: string, to: string, budget: BudgetLevel | null): PlannerTransfer | null {
  const routes = (graph.out.get(from) ?? []).filter((t) => t.toId === to);
  routes.sort((a, b) => modeRank(a.mode, budget) - modeRank(b.mode, budget) || a.id.localeCompare(b.id));
  return routes[0] ?? null;
}

/** Fewest-hops chain of routes from A to B (breadth-first), or null if unreachable. */
export function routePath(graph: TransferGraph, from: string, to: string, budget: BudgetLevel | null): PlannerTransfer[] | null {
  if (from === to) return [];
  const previous = new Map<string, string>();
  const queue = [from];
  const seen = new Set([from]);
  while (queue.length > 0) {
    const here = queue.shift()!;
    const next = [...new Set((graph.out.get(here) ?? []).map((t) => t.toId))].sort();
    for (const n of next) {
      if (seen.has(n)) continue;
      seen.add(n);
      previous.set(n, here);
      if (n === to) {
        const stops = [to];
        while (stops[0] !== from) stops.unshift(previous.get(stops[0]!)!);
        const path: PlannerTransfer[] = [];
        for (let i = 0; i < stops.length - 1; i++) {
          const leg = directRoute(graph, stops[i]!, stops[i + 1]!, budget);
          if (!leg) return null;
          path.push(leg);
        }
        return path;
      }
      queue.push(n);
    }
  }
  return null;
}

export interface StayPlan {
  /** Where the trip starts (and should end). */
  gateway: PlannerPlace;
  /** Places to sleep in, in visiting order (gateway first). */
  stays: PlannerPlace[];
  /** Day trips: place -> the stay it's visited from. */
  dayTrips: Map<string, string>;
  /** Places that can't be reached from the gateway with published routes. */
  unreachable: PlannerPlace[];
}

/**
 * Orders the chosen places into a route. A chosen place whose only
 * connections are to one other chosen place (a small island reached by boat
 * from a hub, say) becomes a day trip from that hub rather than a stay.
 */
export function planStays(catalog: PlannerCatalog, placeIds: readonly string[], graph: TransferGraph): StayPlan | null {
  const chosen = catalog.places
    .filter((p) => placeIds.includes(p.id))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const gateway = chosen[0];
  if (!gateway) return null;
  const chosenIds = new Set(chosen.map((p) => p.id));

  const dayTrips = new Map<string, string>();
  for (const p of chosen.slice(1)) {
    const links = [...(graph.neighbours.get(p.id) ?? [])];
    if (links.length === 1 && chosenIds.has(links[0]!)) {
      const hub = links[0]!;
      const hubIsStay = hub === gateway.id || (graph.neighbours.get(hub)?.size ?? 0) > 1;
      if (hubIsStay) dayTrips.set(p.id, hub);
    }
  }

  // Visit stays by following routes outward from the gateway (breadth-first, then sort order).
  const stayCandidates = chosen.filter((p) => !dayTrips.has(p.id));
  const order: PlannerPlace[] = [gateway];
  const unreachable: PlannerPlace[] = [];
  let here = gateway.id;
  const left = new Set(stayCandidates.slice(1).map((p) => p.id));
  while (left.size > 0) {
    let best: { id: string; hops: number; sort: number } | null = null;
    for (const id of left) {
      const path = routePath(graph, here, id, null);
      if (!path) continue;
      const sort = catalog.places.find((p) => p.id === id)!.sortOrder;
      if (!best || path.length < best.hops || (path.length === best.hops && sort < best.sort)) best = { id, hops: path.length, sort };
    }
    if (!best) {
      for (const id of left) unreachable.push(chosen.find((p) => p.id === id)!);
      break;
    }
    order.push(chosen.find((p) => p.id === best.id)!);
    left.delete(best.id);
    here = best.id;
  }
  for (const [trip, hub] of dayTrips) {
    if (!order.some((p) => p.id === hub)) {
      dayTrips.delete(trip);
      unreachable.push(chosen.find((p) => p.id === trip)!);
    }
  }
  return { gateway, stays: order, dayTrips, unreachable };
}
