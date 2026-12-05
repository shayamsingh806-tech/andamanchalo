/**
 * How well a POI suits a traveller: interests, special needs and season.
 * Used by the quick planner, the AI candidate list and "similar
 * alternatives". Matching uses our own categories and interest tags only.
 */
import type { PlannerPoi, PoiCategory } from "./catalog";
import { travelMonth, type Interest, type TripInputs } from "./schema";

export const INTEREST_CATEGORIES: Record<Interest, readonly PoiCategory[]> = {
  beaches: ["beach", "island"],
  scuba_snorkelling: ["dive", "snorkel"],
  adventure: ["water_sport", "dive", "trek", "cave"],
  history: ["historical_site", "museum", "show"],
  nature: ["nature", "wildlife", "cave", "waterfall", "park", "trek"],
  food: ["market"],
  photography: ["viewpoint"],
  relaxation: ["beach", "park", "cruise"],
};

/** Interest tag slugs on content ("scuba_snorkelling" -> "scuba-snorkelling"). */
export const interestTag = (interest: Interest) => interest.replace(/_/g, "-");

export function matchesInterest(poi: PlannerPoi, interest: Interest): boolean {
  if (INTEREST_CATEGORIES[interest].includes(poi.category)) return true;
  if (poi.tags.includes(interestTag(interest))) return true;
  return interest === "photography" && (poi.bestTimes.includes("sunrise") || poi.bestTimes.includes("sunset"));
}

/**
 * Hard exclusions from what the traveller told us. Only a verified "no"
 * excludes: unknown suitability (null) is left to the engine's warnings.
 */
export function excludedReason(poi: PlannerPoi, inputs: TripInputs): string | null {
  const needs = new Set(inputs.needs);
  if (needs.has("non_swimmer") && poi.requiresSwimming === true) return "it requires swimming";
  if ((needs.has("kids") || inputs.children > 0) && poi.kidFriendly === false) return "it isn't suitable for young children";
  if (needs.has("elderly") && poi.elderlyFriendly === false) return "it may be hard going for older travellers";
  if (needs.has("mobility") && poi.mobilityFriendly === false) return "it isn't accessible for limited mobility";
  return null;
}

/** Higher is a better fit. */
export function poiScore(poi: PlannerPoi, inputs: TripInputs): number {
  let score = 1;
  for (const interest of inputs.interests) if (matchesInterest(poi, interest)) score += 3;
  const month = travelMonth(inputs);
  if (month != null && poi.bestMonths.length > 0) score += poi.bestMonths.includes(month) ? 1 : -2;
  if ((inputs.travellerType === "honeymoon" || inputs.travellerType === "couple") && poi.bestTimes.includes("sunset")) score += 1;
  if ((inputs.travellerType === "family" || inputs.children > 0) && poi.kidFriendly === true) score += 1;
  if (inputs.needs.includes("elderly") && poi.elderlyFriendly === true) score += 1;
  return score;
}

/** POIs like `poi` (same island first, sharing a category or interest), best first. */
export function similarPois(
  poi: PlannerPoi,
  pois: readonly PlannerPoi[],
  inputs: TripInputs,
  exclude: ReadonlySet<string>,
  limit = 6,
): PlannerPoi[] {
  const interestsOf = (p: PlannerPoi) => new Set(Object.keys(INTEREST_CATEGORIES).filter((i) => matchesInterest(p, i as Interest)));
  const mine = interestsOf(poi);
  return pois
    .filter((p) => p.id !== poi.id && !exclude.has(p.id) && excludedReason(p, inputs) === null)
    .map((p) => {
      let s = 0;
      if (p.placeId === poi.placeId) s += 4;
      if (p.category === poi.category) s += 3;
      for (const i of interestsOf(p)) if (mine.has(i)) s += 1;
      return { p, s: s + poiScore(p, inputs) / 10 };
    })
    .filter((x) => x.s >= 1.5)
    .sort((a, b) => b.s - a.s || a.p.name.localeCompare(b.p.name))
    .slice(0, limit)
    .map((x) => x.p);
}
