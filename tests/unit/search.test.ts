/**
 * Phase 3 search: the pure parts (fusion, normalisation, filters, citation
 * filtering, tickets, chunking, excerpts, documents) that decide what a
 * visitor sees and what the AI is allowed to say.
 */
import { describe, expect, it } from "vitest";
import type { ContentIndex } from "@/lib/data/index-types";
import type { EditorialPage, ItineraryPage, PoiPage } from "@/lib/data/pages";
import { hashEmbedding, mockEmbeddings } from "@/lib/embeddings/mock";
import { chunkText } from "@/lib/search/chunk";
import { createCitationFilter, tidyAnswer } from "@/lib/search/citations";
import { buildSearchDocument, isSearchable } from "@/lib/search/document";
import { excerpt, queryTerms } from "@/lib/search/excerpt";
import {
  itineraryBuilderHref,
  mergeFilters,
  parseSearchParams,
  searchHref,
} from "@/lib/search/filters";
import { MAX_QUERY_LENGTH, normalizeQuery, scrubPii } from "@/lib/search/normalize";
import { placeBySlug, placeOptions, searchablePlaces } from "@/lib/search/places";
import { mockAnswer, mockParse, NO_ANSWER, parseSchema, toFilters } from "@/lib/search/prompts";
import { fuseCandidates, reciprocalRankFusion, rrfScore, RRF_K } from "@/lib/search/rrf";
import { starterSearches } from "@/lib/search/suggest";
import { isDefaultReading, MAX_SOURCES, signTicket, TICKET_TTL_MS, verifyTicket } from "@/lib/search/ticket";
import { dest, guide, itinerary, poi } from "./fixtures";

describe("reciprocal rank fusion", () => {
  it("scores 1/(k + rank) per list and ignores missing ranks", () => {
    expect(RRF_K).toBe(60);
    expect(rrfScore([1])).toBeCloseTo(1 / 61);
    expect(rrfScore([1, 3, null])).toBeCloseTo(1 / 61 + 1 / 63);
    expect(rrfScore([null, undefined, 0, -2])).toBe(0);
    expect(rrfScore([2], 10)).toBeCloseTo(1 / 12);
  });

  it("ranks a page found by several methods above one a single method put first", () => {
    const fused = reciprocalRankFusion([
      ["only-keyword", "both"],
      ["only-vector", "both"],
    ]);
    expect(fused[0]!.id).toBe("both");
    expect(fused.map((f) => f.id)).toEqual(["both", "only-keyword", "only-vector"]);
  });

  it("counts an id once per list, at its best rank", () => {
    const [a] = reciprocalRankFusion([["a", "b", "a", "a"]]);
    expect(a!.score).toBeCloseTo(1 / 61);
  });

  it("fuses candidate rows, drops rows in no list, and breaks ties by keyword rank then title", () => {
    const row = (title: string, keywordRank: number | null, fuzzyRank: number | null, vectorRank: number | null) => ({
      title,
      keywordRank,
      fuzzyRank,
      vectorRank,
    });
    const fused = fuseCandidates([
      row("Zeta", null, 1, null),
      row("Alpha", null, 1, null),
      row("Keyword first", 1, null, null),
      row("Nowhere", null, null, null),
      row("All three", 3, 2, 4),
    ]);
    expect(fused.map((r) => r.title)).toEqual(["All three", "Keyword first", "Alpha", "Zeta"]);
    expect(fused[0]!.score).toBeCloseTo(1 / 63 + 1 / 62 + 1 / 64);
  });
});

describe("query normalisation and PII scrubbing", () => {
  it("normalises case, spacing, control characters and trailing punctuation", () => {
    expect(normalizeQuery("  Best time to VISIT   Havelock?? ")).toBe("best time to visit havelock");
    expect(normalizeQuery("scuba\u0000diving\n\tneil!")).toBe("scuba diving neil");
    expect(normalizeQuery("ＨＡＶＥＬＯＣＫ")).toBe("havelock"); // full-width (NFKC)
    expect(normalizeQuery("?!.")).toBe("");
    expect(normalizeQuery("x".repeat(500))).toHaveLength(MAX_QUERY_LENGTH);
  });

  it("removes e-mails, links, phone numbers and ID codes but keeps budgets", () => {
    expect(scrubPii("mail me at a.b+c@example.co.in please")).toBe("mail me at [email] please");
    expect(scrubPii("see https://example.com/x?y=1 now")).toBe("see [link] now");
    expect(scrubPii("call +91 98765 43210")).toBe("call [phone]");
    expect(scrubPii("call 98765-43210")).toBe("call [phone]");
    expect(scrubPii("pnr ab12345678")).toBe("pnr [number]");
    expect(scrubPii("trip under 40000 for 5 days")).toBe("trip under 40000 for 5 days");
    expect(scrubPii("budget 40k 2026")).toBe("budget 40k 2026");
  });
});

describe("search URL state", () => {
  it("reads valid params and ignores invalid ones", () => {
    const state = parseSearchParams({
      q: "beaches",
      type: "things-to-do",
      place: "havelock-island",
      category: "beach",
      month: "12",
      budget: "40000",
      days: "5",
      traveller: "family",
      drop: "month,nope,month",
      ai: "0",
    });
    expect(state).toEqual({
      q: "beaches",
      group: "things-to-do",
      explicit: {
        place: "havelock-island",
        category: "beach",
        month: 12,
        budgetMaxInr: 40000,
        durationDays: 5,
        travellerType: "family",
      },
      drop: ["month"],
      ai: false,
    });

    const bad = parseSearchParams({
      q: ["first", "second"],
      type: "spaceships",
      place: "../etc",
      category: "casino",
      month: "13",
      budget: "5",
      days: "1e3",
      traveller: "pets",
    });
    expect(bad).toEqual({ q: "first", group: null, explicit: {}, drop: [], ai: true });
  });

  it("lets the visitor's filters win and AI fill gaps unless dropped", () => {
    expect(
      mergeFilters({ month: 1 }, { month: 12, place: "neil-island", travellerType: "family" }, ["travellerType"]),
    ).toEqual({ month: 1, place: "neil-island" });
  });

  it("round-trips through searchHref and leaves defaults out", () => {
    expect(searchHref({})).toBe("/search");
    const state = parseSearchParams({ q: "quiet beaches", place: "neil-island", drop: "month", ai: "0" });
    const href = searchHref(state);
    expect(href).toBe("/search?q=quiet+beaches&place=neil-island&drop=month&ai=0");
    const params = Object.fromEntries(new URL(href, "https://x.test").searchParams);
    expect(parseSearchParams(params)).toEqual(state);
  });

  it("sends the query and filters, except category, to the itinerary builder", () => {
    expect(
      itineraryBuilderHref("/itinerary-builder", " family trip ", {
        place: "havelock-island",
        category: "beach",
        durationDays: 5,
      }),
    ).toBe("/itinerary-builder?q=family+trip&place=havelock-island&days=5");
    expect(itineraryBuilderHref("/itinerary-builder", "  ", {})).toBe("/itinerary-builder");
  });
});

describe("answer tickets", () => {
  const ids = ["7f0c1a52-0d5e-4a43-9b6e-2b1f6c1d9a01", "7f0c1a52-0d5e-4a43-9b6e-2b1f6c1d9a02"];

  it("verifies a ticket it signed", () => {
    const now = 1_800_000_000_000;
    const token = signTicket({ q: "quiet beaches", ids, cacheable: true }, now);
    expect(verifyTicket(token, now + 1000)).toEqual({ q: "quiet beaches", ids, cacheable: true, exp: now + TICKET_TTL_MS });
  });

  it("rejects tampered, malformed and expired tickets", () => {
    const now = 1_800_000_000_000;
    const token = signTicket({ q: "quiet beaches", ids, cacheable: true }, now);
    const [payload, signature] = token.split(".");

    const forged = Buffer.from(JSON.stringify({ q: "x", ids, cacheable: true, exp: now + TICKET_TTL_MS })).toString(
      "base64url",
    );
    expect(verifyTicket(`${forged}.${signature}`, now)).toBeNull();
    expect(verifyTicket(`${payload}.${signature!.slice(0, -2)}AA`, now)).toBeNull();
    expect(verifyTicket(`${payload}`, now)).toBeNull();
    expect(verifyTicket(`${token}.extra`, now)).toBeNull();
    expect(verifyTicket("", now)).toBeNull();
    expect(verifyTicket(token, now + TICKET_TTL_MS + 1)).toBeNull();
  });

  it("refuses more sources than an answer may use", () => {
    const many = Array.from({ length: MAX_SOURCES + 1 }, (_, i) => ids[0]!.replace(/01$/, String(10 + i)));
    expect(verifyTicket(signTicket({ q: "q", ids: many, cacheable: false }))).toBeNull();
  });

  it("caches only the default reading of a query", () => {
    expect(isDefaultReading({ explicit: {}, drop: [], ai: true })).toBe(true);
    expect(isDefaultReading({ explicit: { month: 1 }, drop: [], ai: true })).toBe(false);
    expect(isDefaultReading({ explicit: {}, drop: ["month"], ai: true })).toBe(false);
    expect(isDefaultReading({ explicit: {}, drop: [], ai: false })).toBe(false);
  });
});

describe("citation filter", () => {
  const run = (chunks: string[], valid: number[]) => {
    const filter = createCitationFilter(new Set(valid));
    const out = chunks.map((c) => filter.push(c)).join("") + filter.flush();
    return { out, cited: filter.cited() };
  };

  it("keeps valid citations, even when split across chunks", () => {
    expect(run(["Kalapathar is quiet [", "1", "]. Sitapur faces east [2, ", "3]."], [1, 2, 3])).toEqual({
      out: "Kalapathar is quiet [1]. Sitapur faces east [2, 3].",
      cited: [1, 2, 3],
    });
  });

  it("removes numbers that are not retrieved sources", () => {
    expect(run(["Fact [1, 9]. Made up [7]."], [1, 2])).toEqual({ out: "Fact [1]. Made up .", cited: [1] });
    expect(tidyAnswer("Fact [1]. Made up .")).toBe("Fact [1]. Made up.");
  });

  it("passes brackets that are not citations through", () => {
    expect(run(["Bring cash [ATMs are few] and [a", "] note."], [1]).out).toBe("Bring cash [ATMs are few] and [a] note.");
    expect(run(["An open [bracket"], [1]).out).toBe("An open [bracket");
    expect(run(["Long [" + "x".repeat(40)], [1]).out).toBe("Long [" + "x".repeat(40));
  });
});

describe("query understanding (schema, mock parser)", () => {
  const places = [
    { slug: "havelock-island", name: "Havelock Island", aliases: ["Swaraj Dweep"] },
    { slug: "neil-island", name: "Neil Island", aliases: ["Shaheed Dweep"] },
  ];

  it("reads place, month, budget, length, category and traveller type", () => {
    expect(mockParse("quiet beaches near havelock for a family in december under 40k", places)).toEqual({
      place: "havelock-island",
      category: "beach",
      month: 12,
      budget_max_inr: 40000,
      duration_days: null,
      traveller_type: "family",
    });
    expect(mockParse("honeymoon at swaraj dweep 4 nights budget 1.5 lakh", places)).toMatchObject({
      place: "havelock-island",
      traveller_type: "honeymoon",
      duration_days: 5,
      budget_max_inr: 150000,
    });
    expect(mockParse("scuba diving", places)).toMatchObject({ place: null, category: "dive", month: null });
  });

  it("accepts only known places and drops out-of-range values", () => {
    const schema = parseSchema(places.map((p) => p.slug));
    const base = { category: null, month: null, budget_max_inr: null, duration_days: null, traveller_type: null };
    expect(schema.safeParse({ ...base, place: "atlantis" }).success).toBe(false);
    expect(schema.safeParse({ ...base, place: "neil-island" }).success).toBe(true);
    expect(toFilters({ ...base, place: "neil-island", month: 14, budget_max_inr: 50, duration_days: 3 })).toEqual({
      place: "neil-island",
      durationDays: 3,
    });
  });

  it("mock answers quote and cite only the given sources", () => {
    expect(mockAnswer([])).toBe(NO_ANSWER);
    const answer = mockAnswer([
      { n: 1, title: "Kalapathar Beach", url: "/attractions/kalapathar-beach", text: "A quiet beach. More text." },
      { n: 2, title: "Sitapur Beach", url: "/attractions/sitapur-beach", text: "Faces the sunrise!\nSecond line." },
    ]);
    expect(answer).toBe("Kalapathar Beach: A quiet beach. [1] Sitapur Beach: Faces the sunrise! [2]");
  });
});

describe("mock embeddings", () => {
  it("are deterministic, normalised and closer for texts that share words", async () => {
    const provider = mockEmbeddings(64);
    const [a, b, c] = await provider.embed(["quiet beach havelock", "havelock quiet beaches", "ferry timetable port blair"], "document");
    expect(a).toEqual(hashEmbedding("quiet beach havelock", 64));
    expect(Math.hypot(...a!)).toBeCloseTo(1);
    const dot = (x: number[], y: number[]) => x.reduce((s, v, i) => s + v * y[i]!, 0);
    expect(dot(a!, b!)).toBeGreaterThan(dot(a!, c!));
    expect(hashEmbedding("", 8)).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe("chunking", () => {
  it("prefixes every chunk with the title and stays near the size limit", () => {
    const text = Array.from({ length: 40 }, (_, i) => `Line ${i} ${"word ".repeat(15).trim()}.`).join("\n");
    const chunks = chunkText("Neil Island", text, { maxChars: 400, overlapChars: 120 });
    expect(chunks.length).toBeGreaterThan(5);
    for (const chunk of chunks) {
      expect(chunk.startsWith("Neil Island\n")).toBe(true);
      expect(chunk.length).toBeLessThanOrEqual("Neil Island\n".length + 400);
    }
  });

  it("overlaps short boundary lines, splits long lines by sentence, and caps the count", () => {
    const chunks = chunkText("T", "aaaa\nbbbb\ncccc", { maxChars: 10, overlapChars: 5 });
    expect(chunks).toEqual(["T\naaaa\nbbbb", "T\nbbbb\ncccc"]);
    const long = chunkText("T", "One sentence here. Two sentence here. Three sentence here.", { maxChars: 40 });
    expect(long).toEqual(["T\nOne sentence here. Two sentence here.", "T\nThree sentence here."]);
    expect(chunkText("T", "a\n".repeat(200), { maxChars: 2, overlapChars: 0, maxChunks: 3 })).toHaveLength(3);
    expect(chunkText("Only a title", "")).toEqual(["Only a title"]);
  });
});

describe("source excerpts", () => {
  it("drops stop words and short tokens from query terms", () => {
    expect(queryTerms("What is the best time to visit Neil Island?")).toEqual(["time", "visit", "neil", "island"]);
  });

  it("returns short text whole", () => {
    expect(excerpt("Line one\n\n  Line two  ", "anything")).toBe("Line one\nLine two");
  });

  it("keeps the lead lines, then the lines that match the question, in page order", () => {
    const lines = [
      "Neil Island is small and quiet.",
      "Summary line.",
      ...Array.from({ length: 30 }, (_, i) => `Filler paragraph ${i} about nothing in particular at all.`),
      "Snorkelling at Bharatpur beach is easy for beginners.",
      "More filler that does not match the question at all.",
    ];
    const out = excerpt(lines.join("\n"), "where to snorkel on neil", 120);
    expect(out.split("\n")).toEqual([
      "Neil Island is small and quiet.",
      "Summary line.",
      "Snorkelling at Bharatpur beach is easy for beginners.",
    ]);
  });

  it("cuts a single over-long line at a word boundary", () => {
    const out = excerpt(`${"word ".repeat(100)}`, "word", 23);
    expect(out).toBe("word word word word…");
  });
});

/* ---- content-index helpers ------------------------------------------------ */

const index: ContentIndex = {
  destinations: [
    dest("andaman", "country", null),
    dest("south-andaman", "region", "andaman"),
    dest("havelock-island", "place", "south-andaman", {
      name: "Havelock Island",
      label: "Havelock Island (Swaraj Dweep)",
      sortOrder: 1,
    }),
    dest("neil-island", "place", "south-andaman", { name: "Neil Island", label: "Neil Island (Shaheed Dweep)", sortOrder: 2 }),
    dest("hidden-isle", "place", "south-andaman", { noindex: true }),
  ],
  pois: [
    poi("kalapathar-beach", "havelock-island", { name: "Kalapathar Beach", label: "Kalapathar Beach" }),
    poi("bharatpur-snorkelling", "neil-island", { kind: "activity", category: "snorkel" }),
  ],
  guides: [guide("best-time", ["havelock-island", "south-andaman"], { primaryDestinationId: "havelock-island" })],
  itineraries: [itinerary("five-days", "south-andaman", { placeIds: ["havelock-island", "neil-island", "south-andaman"] })],
  authors: [],
};

describe("places and starter searches", () => {
  it("offers indexable places with aliases from their labels", () => {
    expect(searchablePlaces(index).map((p) => p.slug)).toEqual(["havelock-island", "neil-island"]);
    expect(placeOptions(index)).toEqual([
      { slug: "havelock-island", name: "Havelock Island", aliases: ["Swaraj Dweep"] },
      { slug: "neil-island", name: "Neil Island", aliases: ["Shaheed Dweep"] },
    ]);
    expect(placeBySlug(index, "hidden-isle")).toBeNull();
    expect(placeBySlug(index, "neil-island")?.name).toBe("Neil Island");
    expect(placeBySlug(index, undefined)).toBeNull();
  });

  it("builds starter searches only from content we have", () => {
    expect(starterSearches(index)).toEqual([
      "things to do in havelock island",
      "things to do in neil island",
      "best beaches",
      "snorkelling",
      "itinerary",
    ]);
  });
});

/* ---- documents ------------------------------------------------------------ */

const editorial = (id: string, extra: Partial<EditorialPage> = {}): EditorialPage => ({
  id,
  summary: null,
  quickAnswer: null,
  body: null,
  blocks: [],
  faqs: [],
  sources: [],
  author: null,
  factChecker: null,
  hero: null,
  og: null,
  seoTitle: null,
  seoDescription: null,
  canonicalPath: null,
  noindex: false,
  publishedAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  ...extra,
});

describe("search documents", () => {
  const poiPage: PoiPage = {
    ...editorial("kalapathar-beach", {
      quickAnswer: "A quiet beach on the east coast of Havelock. Entry fee: [TODO-VERIFY: entry fee]",
      faqs: [
        { id: "f1", question: "Is it good for sunrise?", answer: "Yes, it faces east.", verifiedAt: null },
        { id: "f2", question: "Opening hours?", answer: "TODO-VERIFY: opening hours", verifiedAt: null },
      ],
    }),
    kind: "attraction",
    category: "beach",
    slug: "kalapathar-beach",
    name: "Kalapathar Beach",
    displayName: null,
    altNames: ["Kala Pathar"],
    sameAs: [],
    destinationId: "havelock-island",
    area: null,
    lat: 12.0,
    lng: 93.0,
    bestTimeOfDay: ["morning"],
    bestMonths: [12, 1, 11],
  } as PoiPage;

  it("indexes only verified text, so placeholders can't reach results or answers", () => {
    const doc = buildSearchDocument({ entry: index.pois[0]!, page: poiPage } as never, index)!;
    expect(doc.body_text).toContain("A quiet beach on the east coast of Havelock.");
    expect(doc.body_text).toContain("Q: Is it good for sunrise?");
    expect(doc.body_text).not.toMatch(/TODO|Opening hours|Entry fee/);
    expect(JSON.stringify(doc)).not.toContain("TODO-VERIFY");
    expect(doc).toMatchObject({
      entity_type: "poi",
      title: "Kalapathar Beach",
      category: "beach",
      destination_id: "havelock-island",
      region_id: "south-andaman",
      place_ids: ["havelock-island"],
      months: [1, 11, 12],
      tags: ["Kala Pathar"],
    });
  });

  it("hashes content so unchanged pages are not re-embedded", () => {
    const a = buildSearchDocument({ entry: index.pois[0]!, page: poiPage } as never, index)!;
    const b = buildSearchDocument({ entry: index.pois[0]!, page: poiPage } as never, index)!;
    const c = buildSearchDocument(
      { entry: index.pois[0]!, page: { ...poiPage, quickAnswer: "Changed." } } as never,
      index,
    )!;
    expect(a.content_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.content_hash).toBe(b.content_hash);
    expect(c.content_hash).not.toBe(a.content_hash);
  });

  it("lists an itinerary's days and only real places", () => {
    const page = {
      ...editorial("five-days", { summary: "Five relaxed days." }),
      slug: "five-days",
      title: "five-days",
      days: 5,
      regionId: "south-andaman",
      travellerTypes: ["family", "couple"],
      budgetLevel: null,
      estCostMin: null,
      estCostMax: null,
      items: [
        { id: "1", day: 1, slot: "morning", position: 0, poiId: null, customTitle: "Arrive in Port Blair", notes: "Check in.", startTime: null, durationMinutes: null, transfer: null },
        { id: "2", day: 2, slot: "morning", position: 0, poiId: "kalapathar-beach", customTitle: null, notes: "Ferry at [TODO-VERIFY: time]", startTime: null, durationMinutes: null, transfer: null },
      ],
    } as unknown as ItineraryPage;
    const doc = buildSearchDocument({ entry: index.itineraries[0]!, page } as never, index)!;
    expect(doc.body_text).toContain("Day 1: Arrive in Port Blair: Check in");
    expect(doc.body_text).toContain("Day 2: Kalapathar Beach: Ferry at");
    expect(doc.body_text).not.toContain("TODO");
    expect(doc.place_ids).toEqual(["havelock-island", "neil-island"]);
    expect(doc.traveller_types).toEqual(["couple", "family"]);
    expect(doc.duration_days).toBe(5);
  });

  it("leaves the country page and noindex pages out", () => {
    expect(isSearchable(index.destinations[0]!)).toBe(false);
    expect(isSearchable(index.destinations[4]!)).toBe(false);
    expect(isSearchable(index.destinations[2]!)).toBe(true);
    expect(isSearchable(index.guides[0]!)).toBe(true);
  });
});
