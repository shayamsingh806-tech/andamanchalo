import { describe, expect, it } from "vitest";
import type { ContentIndex } from "@/lib/data/index-types";
import { haversineKm, relatedEntries } from "@/lib/related";
import { dest, guide, poi } from "./fixtures";

function index(): ContentIndex {
  return {
    destinations: [
      dest("india", "country", null),
      dest("andaman", "region", "india"),
      dest("other-region", "region", "india"),
      dest("havelock", "place", "andaman", { tags: ["beaches"] }),
      dest("neil", "place", "andaman", { tags: ["beaches", "relaxation"] }),
      dest("far-away", "place", "other-region", { tags: ["beaches"] }),
    ],
    pois: [
      poi("radhanagar", "havelock", { tags: ["beaches"], lat: 11.98, lng: 92.95 }),
      poi("elephant", "havelock", { tags: ["beaches", "scuba-snorkelling"], lat: 12.0, lng: 93.0 }),
      poi("laxmanpur", "neil", { tags: ["beaches"] }),
      poi("museum", "far-away", { category: "museum" }),
      poi("hidden", "havelock", { noindex: true }),
    ],
    guides: [guide("havelock-guide", ["havelock"]), guide("elsewhere-guide", ["far-away"])],
    itineraries: [],
    authors: [],
  };
}

describe("haversineKm", () => {
  it("is zero for the same point and symmetric", () => {
    expect(haversineKm(11.6, 92.7, 11.6, 92.7)).toBe(0);
    expect(haversineKm(11.6, 92.7, 12.0, 93.0)).toBeCloseTo(haversineKm(12.0, 93.0, 11.6, 92.7));
  });

  it("matches a known distance within 1%", () => {
    // Delhi (28.6139, 77.2090) to Mumbai (19.0760, 72.8777) is about 1,150 km.
    expect(haversineKm(28.6139, 77.209, 19.076, 72.8777)).toBeGreaterThan(1140);
    expect(haversineKm(28.6139, 77.209, 19.076, 72.8777)).toBeLessThan(1160);
  });
});

describe("relatedEntries", () => {
  it("ranks same-place, same-tag, nearby attractions first and excludes self and noindex", () => {
    const idx = index();
    const target = idx.pois.find((p) => p.id === "radhanagar")!;
    const related = relatedEntries(idx, target, ["poi"]);
    expect(related.map((r) => r.entry.id)).toEqual(["elephant", "laxmanpur"]);
    // elephant: region 3 + place 2 + tag 1 + category 1 + within 10 km 2
    expect(related[0]!.score).toBe(9);
  });

  it("does not link pages from another region unless they share something", () => {
    const idx = index();
    const target = idx.destinations.find((d) => d.id === "havelock")!;
    const places = relatedEntries(idx, target, ["destination"]);
    expect(places.map((r) => r.entry.id)).toEqual(["neil", "far-away"]);
    expect(places[1]!.score).toBe(1); // shared tag only
  });

  it("links guides about the place above other guides", () => {
    const idx = index();
    const target = idx.destinations.find((d) => d.id === "havelock")!;
    const guides = relatedEntries(idx, target, ["guide"]);
    expect(guides.map((r) => r.entry.id)).toEqual(["havelock-guide"]);
  });

  it("never returns countries or regions, and respects max", () => {
    const idx = index();
    const target = idx.pois[0]!;
    const all = relatedEntries(idx, target, ["destination", "poi", "guide"], 2);
    expect(all).toHaveLength(2);
    expect(all.every((r) => r.entry.type !== "destination" || r.entry.kind === "place")).toBe(true);
  });
});
