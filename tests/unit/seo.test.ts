import { describe, expect, it } from "vitest";
import { todo } from "@/lib/content/todo";
import {
  articleJsonLd,
  breadcrumbJsonLd,
  faqPageJsonLd,
  organizationJsonLd,
  profilePageJsonLd,
  schemas,
  touristAttractionJsonLd,
  touristDestinationJsonLd,
  touristTripJsonLd,
  validateJsonLd,
  websiteJsonLd,
} from "@/lib/seo/jsonld";
import { DESCRIPTION_MAX, TITLE_MAX, fullTitle, pageMetadata, pickDescription, truncate } from "@/lib/seo/metadata";

const place = {
  name: "Havelock Island (Swaraj Dweep)",
  altNames: ["Swaraj Dweep", todo("another name")],
  description: `Beaches and diving. ${todo("best months")}`,
  path: "/destinations/india/andaman-and-nicobar-islands/havelock-island",
  lat: null,
  lng: null,
  containedIn: { name: "Andaman and Nicobar Islands", path: "/destinations/india/andaman-and-nicobar-islands" },
};

describe("JSON-LD builders", () => {
  it("produce valid Organization and WebSite with SearchAction", () => {
    expect(organizationJsonLd()?.["@type"]).toBe("Organization");
    const site = websiteJsonLd()!;
    expect(site.potentialAction.target.urlTemplate).toMatch(/\/search\?q=\{search_term_string\}$/);
  });

  it("strip placeholders from destinations instead of publishing them", () => {
    const d = touristDestinationJsonLd({ ...place, attractions: [{ name: "Radhanagar Beach", path: "/attractions/radhanagar-beach" }] })!;
    expect(d.alternateName).toEqual(["Swaraj Dweep"]);
    expect(d.description).toBe("Beaches and diving.");
    expect(JSON.stringify(d)).not.toContain("TODO-VERIFY");
    expect(d.url).toMatch(/^https?:\/\//);
    expect(d.geo).toBeUndefined();
  });

  it("adds AggregateRating to attractions only when real reviews exist", () => {
    expect(touristAttractionJsonLd({ ...place, rating: null })!.aggregateRating).toBeUndefined();
    expect(touristAttractionJsonLd({ ...place, rating: { count: 0, average: null } })!.aggregateRating).toBeUndefined();
    const rated = touristAttractionJsonLd({ ...place, rating: { count: 12, average: 4.456 } })!;
    expect(rated.aggregateRating).toEqual({ "@type": "AggregateRating", ratingValue: 4.5, reviewCount: 12, bestRating: 5, worstRating: 1 });
  });

  it("marks up visible reviews only alongside a real aggregate", () => {
    const reviews = [
      { title: "Clear water", body: "Calm and clear in the morning.", rating: 4, publishedAt: "2026-11-01T00:00:00Z", authorName: "Asha", authorPath: "/travellers/asha" },
    ];
    expect(touristAttractionJsonLd({ ...place, rating: null, reviews })!.review).toBeUndefined();
    const rated = touristAttractionJsonLd({ ...place, rating: { count: 1, average: 4 }, reviews })!;
    expect(rated.review).toEqual([
      {
        "@type": "Review",
        name: "Clear water",
        reviewBody: "Calm and clear in the morning.",
        datePublished: "2026-11-01T00:00:00Z",
        author: { "@type": "Person", name: "Asha", url: expect.stringMatching(/\/travellers\/asha$/) },
        reviewRating: { "@type": "Rating", ratingValue: 4, bestRating: 5, worstRating: 1 },
      },
    ]);
  });

  it("credits a traveller story to the traveller's profile", () => {
    const a = articleJsonLd({
      headline: "Five slow days on Havelock",
      path: "/stories/five-slow-days",
      modifiedAt: "2026-12-01T00:00:00Z",
      author: { name: "Asha", slug: "asha", path: "/travellers/asha", isTeam: false },
    })!;
    expect(a.author).toMatchObject({ "@type": "Person", name: "Asha", url: expect.stringMatching(/\/travellers\/asha$/) });
  });

  it("never puts ratings on the organisation (self-serving reviews)", () => {
    expect(schemas.Organization.shape).not.toHaveProperty("aggregateRating");
    expect(Object.keys(organizationJsonLd()!)).not.toContain("aggregateRating");
  });

  it("builds TouristTrip with an ordered ItemList", () => {
    const trip = touristTripJsonLd({
      name: "5 Days in Andaman",
      path: "/itineraries/5-days",
      stops: [{ name: "Cellular Jail National Memorial", path: "/attractions/cellular-jail" }, { name: "Radhanagar Beach" }],
    })!;
    expect(trip.itinerary.itemListElement.map((i) => i.position)).toEqual([1, 2]);
    expect(touristTripJsonLd({ name: "Empty", path: "/x", stops: [] })).toBeNull();
  });

  it("marks up only fully verified FAQs", () => {
    const faq = faqPageJsonLd([
      { question: "Is Havelock worth visiting?", answer: "Yes, for its beaches." },
      { question: "Ferry time?", answer: todo("crossing time") },
    ])!;
    expect(faq.mainEntity).toHaveLength(1);
    expect(faqPageJsonLd([{ question: "Ferry time?", answer: todo("crossing time") }])).toBeNull();
  });

  it("builds BreadcrumbList with absolute URLs", () => {
    const crumbs = breadcrumbJsonLd([{ name: "Home", href: "/" }, { name: "Guides", href: "/guides" }])!;
    expect(crumbs.itemListElement[1]).toMatchObject({ position: 2, name: "Guides" });
    expect(crumbs.itemListElement[1]!.item).toMatch(/^https?:\/\/.+\/guides$/);
  });

  it("describes a team byline as an Organization, a person as a Person", () => {
    const team = { name: "Andaman Chalo Editorial Team", slug: "andaman-chalo-editorial-team", isTeam: true, jobTitle: "Editorial team" };
    const article = articleJsonLd({ headline: "Best time to visit", path: "/guides/best-time", modifiedAt: "2026-12-04T00:00:00Z", author: team })!;
    expect(article.author["@type"]).toBe("Organization");
    expect(article.author.jobTitle).toBeUndefined();
    const person = profilePageJsonLd({ name: "A Writer", slug: "a-writer", isTeam: false, jobTitle: "Editor", modifiedAt: null })!;
    expect(person.mainEntity["@type"]).toBe("Person");
  });

  it("rejects placeholders and relative URLs outright", () => {
    expect(() =>
      validateJsonLd("FAQPage", {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: [{ "@type": "Question", name: "Q?", acceptedAnswer: { "@type": "Answer", text: todo("x") } }],
      }),
    ).toThrow(/TODO-VERIFY/);
    expect(() =>
      validateJsonLd("BreadcrumbList", {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: "/" }],
      }),
    ).toThrow(/absolute/);
  });
});

describe("metadata", () => {
  it("keeps titles within 60 characters and adds the brand when it fits", () => {
    expect(fullTitle("Guides")).toBe("Guides | Andaman Chalo");
    const long = fullTitle("Havelock Island (Swaraj Dweep) Travel Guide 2026: Things to Do, Best Time & Tips");
    expect(long.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(long).not.toContain("Andaman Chalo");
  });

  it("builds descriptions of at most 155 characters, never from placeholders", () => {
    expect(pickDescription(null, todo("summary"), "A verified summary.")).toBe("A verified summary.");
    expect(pickDescription("x ".repeat(200)).length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(truncate("one two three four", 10)).toBe("one two…");
  });

  it("sets canonical, hreflang and noindex", () => {
    const meta = pageMetadata({ title: "Guides", description: "d", path: "/guides", noindex: true });
    expect(meta.alternates?.canonical).toBe("/guides");
    expect(meta.alternates?.languages).toEqual({ "en-IN": "/guides", "x-default": "/guides" });
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(pageMetadata({ title: "G", seoTitle: "Custom", description: "d", path: "/g", canonicalPath: "/c" })).toMatchObject({
      title: { absolute: "Custom" },
      alternates: { canonical: "/c" },
    });
  });
});
