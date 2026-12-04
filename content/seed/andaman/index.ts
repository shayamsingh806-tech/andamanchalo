import type { ContentSeed } from "../types";
import { editorialTeam } from "./authors";
import { andamanTree } from "./destinations";
import { andamanGuides } from "./guides";
import { andamanItineraries } from "./itineraries";
import { andamanPois } from "./pois";
import { andamanTransfers } from "./transfers";

/** Andaman & Nicobar launch content (all draft, all facts TODO-VERIFY until checked). */
export const andamanSeed: ContentSeed = {
  authors: [editorialTeam],
  defaultAuthor: editorialTeam.slug,
  destinations: andamanTree,
  pois: andamanPois,
  transfers: andamanTransfers,
  guides: andamanGuides,
  itineraries: andamanItineraries,
};
