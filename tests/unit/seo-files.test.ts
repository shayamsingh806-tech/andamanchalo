import { describe, expect, it } from "vitest";
import type { RichDoc } from "@/lib/content/rich-text";
import type { ContentIndex } from "@/lib/data/index-types";
import { bodyLines, llmsFullTxt, llmsPageText, llmsSections, llmsTxt, type LlmsPage } from "@/lib/seo/llms";
import { AI_CRAWLERS, DEFAULT_AI_CRAWLERS, PRIVATE_PATHS, parseAiCrawlers, robotsRules } from "@/lib/seo/robots";
import {
  isSitemapFile,
  latest,
  sitemapIndexEntries,
  sitemapIndexXml,
  sitemapUrls,
  urlsetXml,
} from "@/lib/seo/sitemap";
import { author, dest, guide, itinerary, poi } from "./fixtures";

const ORIGIN = "https://example.test";

function index(): ContentIndex {
  return {
    destinations: [
      dest("india", "country", null, { lastModified: "2026-01-01T00:00:00Z" }),
      dest("andaman", "region", "india", { url: "/destinations/india/andaman", summary: "Region summary." }),
      dest("havelock", "place", "andaman", {
        name: "Havelock",
        label: "Havelock Island",
        url: "/destinations/india/andaman/havelock",
        summary: "Beaches and reefs. [TODO-VERIFY: ferry time]",
        lastModified: "2026-10-01T00:00:00Z",
      }),
      dest("neil", "place", "andaman", { url: "/destinations/india/andaman/neil", summary: "[TODO-VERIFY: summary]" }),
      dest("hidden-place", "place", "andaman", { noindex: true, lastModified: "2027-01-01T00:00:00Z" }),
    ],
    pois: [
      poi("radhanagar", "havelock", { lastModified: "2026-11-15T00:00:00Z" }),
      poi("snorkelling", "havelock", {
        kind: "activity",
        url: "/things-to-do/havelock/snorkelling",
        lastModified: "2026-11-20T00:00:00Z",
      }),
      poi("secret-cove", "neil", { noindex: true }),
    ],
    guides: [guide("permits", [], { title: "Permits & paperwork", lastModified: "2026-11-25T00:00:00Z" })],
    itineraries: [itinerary("hidden-trip", "andaman", { noindex: true })],
    authors: [author("asha", { name: "Asha" })],
  };
}

describe("sitemaps", () => {
  it("latest() picks the newest valid date", () => {
    expect(latest(["2026-01-01T00:00:00Z", undefined, "not a date", "2026-03-01T00:00:00Z"])).toBe(
      "2026-03-01T00:00:00Z",
    );
    expect(latest([])).toBeUndefined();
  });

  it("knows its file names", () => {
    expect(isSitemapFile("guides")).toBe(true);
    expect(isSitemapFile("stories")).toBe(true);
    expect(isSitemapFile("travellers")).toBe(false);
    expect(isSitemapFile("../etc")).toBe(false);
  });

  it("lists regions and places but not countries or noindex pages", () => {
    const paths = sitemapUrls(index(), "destinations").map((u) => u.path);
    expect(paths).toEqual([
      "/destinations/india/andaman",
      "/destinations/india/andaman/havelock",
      "/destinations/india/andaman/neil",
    ]);
  });

  it("dates a things-to-do list by its newest indexable attraction or activity", () => {
    const urls = sitemapUrls(index(), "things-to-do");
    // Neil's only POI is noindex, so Neil has no list.
    expect(urls).toEqual([
      { path: "/things-to-do/havelock", lastModified: "2026-11-20T00:00:00Z" },
      { path: "/things-to-do/havelock/snorkelling", lastModified: "2026-11-20T00:00:00Z" },
    ]);
  });

  it("dates the home page by the newest indexable change and lists authors", () => {
    const urls = sitemapUrls(index(), "pages");
    // Newest indexable change is the region (fixture default date); the
    // noindex place (2027) must not move the home page's lastmod.
    expect(urls[0]).toEqual({ path: "/", lastModified: "2026-12-01T00:00:00Z" });
    expect(urls.map((u) => u.path)).toContain("/team/asha");
    expect(urls.map((u) => u.path)).toEqual(expect.arrayContaining(["/about", "/contact", "/privacy-policy", "/cookie-policy"]));
  });

  it("leaves files with no indexable URLs out of the sitemap index", () => {
    const files = sitemapIndexEntries(index()).map((f) => f.path);
    expect(files).toContain("/sitemaps/guides.xml");
    // The only itinerary is noindex.
    expect(files).not.toContain("/sitemaps/itineraries.xml");
  });

  it("lists published stories in their own file, dated by their last change", () => {
    const stories = [
      { slug: "five-slow-days", updatedAt: "2026-11-30T00:00:00Z" },
      { slug: "neil-by-bike", updatedAt: "2026-12-02T00:00:00Z" },
    ];
    expect(sitemapUrls(index(), "stories", { stories })).toEqual([
      { path: "/stories", lastModified: "2026-12-02T00:00:00Z" },
      { path: "/stories/five-slow-days", lastModified: "2026-11-30T00:00:00Z" },
      { path: "/stories/neil-by-bike", lastModified: "2026-12-02T00:00:00Z" },
    ]);
    expect(sitemapIndexEntries(index(), { stories }).map((f) => f.path)).toContain("/sitemaps/stories.xml");
    // No published stories: no stories file.
    expect(sitemapIndexEntries(index()).map((f) => f.path)).not.toContain("/sitemaps/stories.xml");
  });

  it("renders absolute, escaped URLs with ISO lastmod, and no lastmod when unknown", () => {
    const xml = urlsetXml(`${ORIGIN}/`, [
      { path: "/guides/a&b", lastModified: "2026-11-25T05:30:00+05:30" },
      { path: "/guides" },
    ]);
    expect(xml).toContain("<loc>https://example.test/guides/a&amp;b</loc><lastmod>2026-11-25T00:00:00.000Z</lastmod>");
    expect(xml).toContain("<url><loc>https://example.test/guides</loc></url>");
    expect(sitemapIndexXml(ORIGIN, [{ path: "/sitemaps/guides.xml" }])).toContain(
      "<sitemap><loc>https://example.test/sitemaps/guides.xml</loc></sitemap>",
    );
  });
});

describe("robots.txt", () => {
  it("blocks everything outside production", () => {
    expect(robotsRules({ production: false, origin: ORIGIN, aiCrawlers: DEFAULT_AI_CRAWLERS })).toEqual({
      rules: { userAgent: "*", disallow: "/" },
    });
  });

  it("allows search engines and, by default, every listed AI crawler", () => {
    const robots = robotsRules({ production: true, origin: `${ORIGIN}/`, aiCrawlers: DEFAULT_AI_CRAWLERS });
    const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];
    expect(robots.sitemap).toBe("https://example.test/sitemap.xml");
    expect(rules).toContainEqual({ userAgent: ["Googlebot", "Bingbot"], allow: "/", disallow: PRIVATE_PATHS });
    expect(rules).toContainEqual({ userAgent: [...AI_CRAWLERS].sort(), allow: "/", disallow: PRIVATE_PATHS });
    expect(rules.some((r) => r.disallow === "/")).toBe(false);
  });

  it("blocks an AI crawler switched off in settings", () => {
    const aiCrawlers = parseAiCrawlers({ GPTBot: false });
    const robots = robotsRules({ production: true, origin: ORIGIN, aiCrawlers });
    const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];
    expect(rules).toContainEqual({ userAgent: ["GPTBot"], disallow: "/" });
    const allowedAi = rules.find((r) => Array.isArray(r.userAgent) && r.userAgent.includes("ClaudeBot"));
    expect(allowedAi?.userAgent).not.toContain("GPTBot");
  });

  it("falls back to the defaults for invalid settings, including names that could inject lines", () => {
    expect(parseAiCrawlers(null)).toEqual(DEFAULT_AI_CRAWLERS);
    expect(parseAiCrawlers({ GPTBot: "no" })).toEqual(DEFAULT_AI_CRAWLERS);
    expect(parseAiCrawlers({ "GPTBot\nDisallow: /": false })).toEqual(DEFAULT_AI_CRAWLERS);
  });
});

describe("llms.txt", () => {
  it("lists indexable pages with verified summaries only", () => {
    const text = llmsTxt(index(), ORIGIN);
    expect(text.startsWith("# Andaman Chalo\n")).toBe(true);
    expect(text).toContain("- [Havelock Island](https://example.test/destinations/india/andaman/havelock): Beaches and reefs.\n");
    // A summary that is only a placeholder leaves the link without a note.
    expect(text).toContain("- [neil](https://example.test/destinations/india/andaman/neil)\n");
    expect(text).toContain("- [Things to do in Havelock](https://example.test/things-to-do/havelock)");
    expect(text).toContain("- [Permits & paperwork](https://example.test/guides/permits)");
    expect(text).toContain("https://example.test/llms-full.txt");
    expect(text).not.toContain("TODO-VERIFY");
    expect(text).not.toContain("hidden-place");
    expect(text).not.toContain("secret-cove");
    expect(text).not.toContain("/destinations/india)");
    // The only itinerary is noindex, so there is no empty section.
    expect(text).not.toContain("## Itineraries");
    expect(text).not.toContain("hidden-trip");
  });

  it("groups sections the way the site does", () => {
    const s = llmsSections(index());
    expect(s.thingsToDo.map((p) => p.id)).toEqual(["havelock"]);
    expect(s.attractions.map((p) => p.id)).toEqual(["radhanagar"]);
    expect(s.activities.map((p) => p.id)).toEqual(["snorkelling"]);
  });
});

describe("llms-full.txt", () => {
  const doc: RichDoc = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Getting there" }] },
      { type: "paragraph", content: [{ type: "text", text: "[TODO-VERIFY: ferry operators and times]" }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "What to pack" }] },
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Reef-safe sunscreen" }] }] },
          { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "[TODO-VERIFY: cash advice]" }] }] },
        ],
      },
    ],
  };

  it("keeps a heading only when verified text follows it", () => {
    expect(bodyLines(doc)).toEqual(["### What to pack", "- Reef-safe sunscreen"]);
    expect(bodyLines(null)).toEqual([]);
  });

  const page = (): LlmsPage => ({
    entry: index().guides[0]!,
    quickAnswer: "Indian citizens need no permit for the main islands. [TODO-VERIFY: confirm current rules]",
    summary: "Summary that should not be used when there is an answer.",
    facts: [
      { label: "Best time", value: "October to May" },
      { label: "Ferry fare", value: "[TODO-VERIFY: fare]" },
    ],
    takeaways: ["Carry ID", "[TODO-VERIFY: permit office hours]"],
    body: doc,
    faqs: [
      { question: "Do I need a permit?", answer: "Not for the main islands." },
      { question: "How much is the permit?", answer: "[TODO-VERIFY: fee]" },
    ],
  });

  it("publishes verified facts, takeaways and FAQs, and nothing unverified", () => {
    const text = llmsPageText(page(), ORIGIN);
    expect(text).toContain("## Permits & paperwork");
    expect(text).toContain("URL: https://example.test/guides/permits");
    expect(text).toContain("Last updated: 2026-11-25");
    expect(text).toContain("Indian citizens need no permit for the main islands.");
    expect(text).not.toContain("Summary that should not be used");
    expect(text).toContain("- Best time: October to May");
    expect(text).not.toContain("Ferry fare");
    expect(text).toContain("- Carry ID");
    expect(text).toContain("Q: Do I need a permit?\nA: Not for the main islands.");
    // An FAQ with any placeholder is left out entirely.
    expect(text).not.toContain("How much is the permit?");
    expect(text).not.toContain("TODO-VERIFY");
  });

  it("joins pages under one header", () => {
    const text = llmsFullTxt([page(), page()], ORIGIN);
    expect(text.startsWith("# Andaman Chalo: full text\n")).toBe(true);
    expect(text).toContain("Page list: https://example.test/llms.txt");
    expect(text.split("\n---\n")).toHaveLength(3);
  });
});
