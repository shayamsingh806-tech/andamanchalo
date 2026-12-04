import { describe, expect, it } from "vitest";
import { andamanTree } from "@/content/seed/andaman/destinations";
import type { DestinationSeed } from "@/content/seed/types";
import { andamanPlace } from "@/lib/routes";
import { andamanPlaces, footerNav, isTodo, mainNav, whatsappLink } from "@/lib/site";

describe("whatsappLink", () => {
  it("builds a wa.me link from an international number", () => {
    expect(whatsappLink("+91 98765 43210")).toBe("https://wa.me/919876543210");
    expect(whatsappLink("+91 98765 43210", "Hi, I'm planning a trip")).toBe(
      "https://wa.me/919876543210?text=Hi%2C%20I'm%20planning%20a%20trip",
    );
  });

  it("returns null without a usable number", () => {
    expect(whatsappLink(undefined)).toBeNull();
    expect(whatsappLink("123")).toBeNull();
  });
});

describe("TODO-VERIFY placeholders", () => {
  it("flags placeholders and blanks", () => {
    expect(isTodo("TODO-VERIFY: phone")).toBe(true);
    expect(isTodo("")).toBe(true);
    expect(isTodo(null)).toBe(true);
    expect(isTodo("+91 1234")).toBe(false);
  });
});

describe("navigation", () => {
  const allLinks = [
    ...mainNav.flatMap((item) =>
      "sections" in item
        ? [...item.sections.flatMap((s) => s.links), ...(item.footer ? [item.footer] : [])]
        : [item],
    ),
    ...footerNav.flatMap((s) => s.links),
  ];

  it("only links to internal paths", () => {
    expect(allLinks.length).toBeGreaterThan(10);
    for (const link of allLinks) expect(link.href, link.label).toMatch(/^\/(?!\/)/);
  });

  it("links every seeded Andaman place", () => {
    const flatten = (d: DestinationSeed): DestinationSeed[] => [d, ...(d.children ?? []).flatMap(flatten)];
    const placeSlugs = flatten(andamanTree)
      .filter((d) => d.kind === "place")
      .map((d) => d.slug);
    expect(andamanPlaces.map((p) => p.href).sort()).toEqual(placeSlugs.map(andamanPlace).sort());
  });
});
