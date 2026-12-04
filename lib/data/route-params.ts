import "server-only";

import { getContentIndex } from "./content-index";
import { staticParams } from "./lookup";

/**
 * Prerendered params for each dynamic content route. Each page and its
 * opengraph-image share these, so every page that is built also gets its
 * share image built. All read the cached content index.
 */
export const routeParams = {
  async region() {
    const index = await getContentIndex();
    const params = index.destinations
      .filter((d) => d.kind === "region" && d.path.length === 2)
      .map((d) => ({ country: d.path[0]!, region: d.path[1]! }));
    return staticParams(params, ["country", "region"]);
  },

  async place() {
    const index = await getContentIndex();
    const params = index.destinations
      .filter((d) => d.kind === "place" && d.path.length === 3)
      .map((d) => ({ country: d.path[0]!, region: d.path[1]!, place: d.path[2]! }));
    return staticParams(params, ["country", "region", "place"]);
  },

  /** Only places with at least one attraction or activity have a list. */
  async thingsToDo() {
    const index = await getContentIndex();
    const withPois = new Set(index.pois.map((p) => p.destinationId));
    const params = index.destinations
      .filter((d) => d.kind === "place" && withPois.has(d.id))
      .map((d) => ({ place: d.slug }));
    return staticParams(params, ["place"]);
  },

  async activity() {
    const index = await getContentIndex();
    const params = index.pois
      .filter((p) => p.kind === "activity")
      .map((p) => ({ place: p.placeSlug, activity: p.slug }));
    return staticParams(params, ["place", "activity"]);
  },

  async attraction() {
    const index = await getContentIndex();
    const params = index.pois.filter((p) => p.kind === "attraction").map((p) => ({ slug: p.slug }));
    return staticParams(params, ["slug"]);
  },

  async guide() {
    const index = await getContentIndex();
    return staticParams(
      index.guides.map((g) => ({ slug: g.slug })),
      ["slug"],
    );
  },

  async itinerary() {
    const index = await getContentIndex();
    return staticParams(
      index.itineraries.map((i) => ({ slug: i.slug })),
      ["slug"],
    );
  },

  async author() {
    const index = await getContentIndex();
    return staticParams(
      index.authors.map((a) => ({ author: a.slug })),
      ["author"],
    );
  },
};
