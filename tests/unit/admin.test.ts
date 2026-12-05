import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/admin/csv";
import { slugify } from "@/lib/admin/entities";
import { fillDays, insightsSchema, percent } from "@/lib/admin/insights";
import { itineraryItemSchema, seoSchema } from "@/lib/admin/schemas";
import { generatedTitle, internalLinkCount, seoChecklist, serpTitle, type ChecklistInput } from "@/lib/admin/seo-check";
import { resolveRedirect, type RedirectRule } from "@/lib/data/redirect-rules";

describe("CSV export", () => {
  it("neutralises spreadsheet formulas typed into public forms", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell("+91 98765")).toBe("'+91 98765");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("Anita")).toBe("Anita");
  });

  it("quotes commas, quotes and newlines, and leaves empties blank", () => {
    expect(csvCell("a, b")).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line 1\nline 2")).toBe('"line 1\nline 2"');
    expect(csvCell(null)).toBe("");
    expect(csvCell({ utm_source: "ig" })).toBe('"{""utm_source"":""ig""}"');
    expect(csvCell(3)).toBe("3");
  });

  it("adds a BOM, a header row and CRLF line endings", () => {
    expect(toCsv(["Name", "Days"], [["Ravi", 5]])).toBe("﻿Name,Days\r\nRavi,5\r\n");
  });
});

describe("redirect rules", () => {
  const rules: RedirectRule[] = [
    { from: "/old", to: "/new", status: 301, prefix: true },
    { from: "/old/special", to: "/elsewhere", status: 308, prefix: false },
    { from: "/a", to: "/b", status: 301, prefix: false },
    { from: "/b", to: "/c", status: 302, prefix: false },
  ];

  it("prefers an exact match, then the longest prefix, keeping the rest of the path", () => {
    expect(resolveRedirect("/old/special", rules)).toEqual({ to: "/elsewhere", permanent: true, hops: 1 });
    expect(resolveRedirect("/old/x/y", rules)).toEqual({ to: "/new/x/y", permanent: true, hops: 1 });
    expect(resolveRedirect("/old", rules)?.to).toBe("/new");
    expect(resolveRedirect("/older", rules)).toBeNull();
  });

  it("collapses chains and marks them temporary if any hop is a 302", () => {
    expect(resolveRedirect("/a", rules)).toEqual({ to: "/c", permanent: false, hops: 2 });
  });

  it("gives up on loops", () => {
    const loop: RedirectRule[] = [
      { from: "/x", to: "/y", status: 301, prefix: false },
      { from: "/y", to: "/x", status: 301, prefix: false },
    ];
    expect(resolveRedirect("/x", loop)).toBeNull();
  });
});

describe("SEO panel", () => {
  const base: ChecklistInput = {
    type: "place",
    seoTitle: null,
    generatedTitle: "Neil Island Travel Guide 2026: Things to Do & Best Time",
    seoDescription: null,
    summary: "A small, quiet island.",
    quickAnswer: null,
    body: null,
    blocks: [],
    faqs: [],
    imageAlts: [],
    hasHero: false,
    hasAuthor: false,
    noindex: false,
    now: new Date("2026-12-05T00:00:00Z"),
  };
  const byId = (input: ChecklistInput) => Object.fromEntries(seoChecklist(input).map((i) => [i.id, i.status]));

  it("generates the same titles as the page templates", () => {
    expect(generatedTitle("region", "South Andaman", null, "2026-03-01T00:00:00Z")).toBe("South Andaman Travel Guide 2026");
    expect(generatedTitle("attraction", "Radhanagar Beach", "Radhanagar Beach (Beach No. 7)", "2026-03-01T00:00:00Z")).toBe(
      "Radhanagar Beach (Beach No. 7): Things to Know Before You Go",
    );
    expect(serpTitle("  Custom  ", "Generated")).toBe("Custom");
  });

  it("fails an over-long title and flags a missing description", () => {
    const r = byId({ ...base, seoTitle: "x".repeat(61) });
    expect(r.title).toBe("fail");
    expect(r.description).toBe("warn");
    expect(byId({ ...base, seoDescription: "y".repeat(160) }).description).toBe("fail");
  });

  it("counts internal links once each, ignoring external ones", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "a", marks: [{ type: "link", attrs: { href: "/guides/ferries" } }] },
            { type: "text", text: "b", marks: [{ type: "link", attrs: { href: "/guides/ferries" } }] },
            { type: "text", text: "c", marks: [{ type: "link", attrs: { href: "https://example.org" } }] },
          ],
        },
      ],
    };
    expect(internalLinkCount(doc, [])).toBe(1);
  });

  it("only counts FAQs without placeholders, and flags stale or generic-alt content", () => {
    const faqs = [
      { question: "Q1?", answer: "A1", verifiedAt: "2026-11-01T00:00:00Z", needsVerification: false },
      { question: "Q2?", answer: "TODO-VERIFY: fee", verifiedAt: null, needsVerification: true },
    ];
    const r = byId({ ...base, faqs, hasHero: true, imageAlts: ["IMG_2041.jpg"] });
    expect(r.faqs).toBe("warn");
    expect(r.alt).toBe("fail");
    expect(r.verified).toBe("warn");
    expect(r.todos).toBe("warn");
    const fresh = byId({ ...base, faqs: [faqs[0]!], hasHero: true, imageAlts: ["Turquoise water at Laxmanpur beach at sunset"] });
    expect(fresh.alt).toBe("pass");
    expect(fresh.verified).toBe("pass");
  });
});

describe("admin form validation", () => {
  it("slugifies names the way the database expects", () => {
    expect(slugify("Havelock Island (Swaraj Dweep)")).toBe("havelock-island-swaraj-dweep");
    expect(slugify("Café & Co.")).toBe("cafe-and-co");
  });

  it("accepts only on-site canonical paths", () => {
    const ok = { slug: "neil-island", noindex: false };
    expect(seoSchema.safeParse({ ...ok, canonical_path: "/guides/x" }).success).toBe(true);
    expect(seoSchema.safeParse({ ...ok, canonical_path: "https://evil.example/x" }).success).toBe(false);
    expect(seoSchema.parse({ ...ok, canonical_path: "" }).canonical_path).toBeNull();
  });

  it("needs a stop to be a visit, a transfer or a titled stop, never two at once", () => {
    const poi = "8b0b1d8e-8f3b-4a59-9b67-2a1d1c0e6a01";
    expect(itineraryItemSchema.safeParse({ day: 1, slot: "morning" }).success).toBe(false);
    expect(itineraryItemSchema.safeParse({ day: 1, slot: "morning", custom_title: "Free time" }).success).toBe(true);
    expect(itineraryItemSchema.safeParse({ day: 1, slot: "morning", poi_id: poi, transfer_route_id: poi }).success).toBe(false);
    expect(itineraryItemSchema.safeParse({ day: 1, slot: "morning", custom_title: "Ferry", start_time: "25:00" }).success).toBe(false);
  });
});

describe("search insights", () => {
  it("parses the RPC payload and fills missing days with zeros", () => {
    const parsed = insightsSchema.parse({
      since: "2026-11-05T00:00:00Z",
      totals: { searches: 4, sessions: 3, zero_results: 2, clicks: 1, avg_latency_ms: null },
      ai: { ok: 3 },
      top: [],
      zero: [],
      daily: [{ day: "2026-12-04", searches: 4, zero_results: 2 }],
    });
    const days = fillDays(parsed.daily, 3, new Date("2026-12-05T06:00:00Z"));
    expect(days.map((d) => [d.day, d.searches])).toEqual([
      ["2026-12-03", 0],
      ["2026-12-04", 4],
      ["2026-12-05", 0],
    ]);
    expect(percent(1, 4)).toBe("25%");
    expect(percent(0, 0)).toBe("–");
  });
});
