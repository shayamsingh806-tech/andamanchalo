import { describe, expect, it } from "vitest";
import { richTextToPlain, rt, type RichDoc } from "@/lib/content/rich-text";
import { cleanStoryDoc, isAllowedStoryHref, STORY_LIMITS, storyInputSchema, storyLinks } from "@/lib/stories/schema";

const longText = "We took the morning ferry and spent the afternoon walking along the beach. ".repeat(5);

const validStory = {
  title: "Five slow days on Havelock",
  body: rt.doc(rt.h2("Getting there"), rt.p(longText)),
  tripStart: "2026-10-01",
  tripEnd: "2026-10-05",
};

describe("story body cleaning", () => {
  it("keeps the formatting stories may use", () => {
    const doc = rt.doc(rt.h2("Day one"), rt.p(rt.bold("Bold"), " and ", rt.link("a guide", "/guides/ferries")));
    expect(cleanStoryDoc(doc)).toEqual(doc);
  });

  it("drops unsafe or unsupported marks but keeps the words", () => {
    const dirty = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "evil", marks: [{ type: "link", attrs: { href: "javascript:alert(1)", target: "_blank" } }] },
            { type: "text", text: " plain", marks: [{ type: "link", attrs: { href: "http://insecure.example" } }] },
            { type: "text", text: " under", marks: [{ type: "underline" }, { type: "italic" }] },
          ],
        },
        { type: "codeBlock", content: [{ type: "text", text: "rm -rf /" }] },
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Big" }] },
        { type: "image", attrs: { src: "https://x" } },
      ],
    };
    expect(cleanStoryDoc(dirty)).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "evil" },
            { type: "text", text: " plain" },
            { type: "text", text: " under", marks: [{ type: "italic" }] },
          ],
        },
        { type: "paragraph", content: [{ type: "text", text: "rm -rf /" }] },
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Big" }] },
      ],
    });
  });

  it("allows https links and site paths only", () => {
    expect(isAllowedStoryHref("https://example.com/a")).toBe(true);
    expect(isAllowedStoryHref("/attractions/radhanagar-beach")).toBe(true);
    expect(isAllowedStoryHref("//evil.example")).toBe(false);
    expect(isAllowedStoryHref("http://example.com")).toBe(false);
    expect(isAllowedStoryHref("mailto:a@b.c")).toBe(false);
  });

  it("lists links for the pre-screen", () => {
    const doc: RichDoc = rt.doc(rt.p(rt.link("x", "https://x.example"), " ", rt.link("y", "/guides")));
    expect(storyLinks(doc)).toEqual(["https://x.example", "/guides"]);
  });
});

describe("story input", () => {
  it("accepts a valid story and fills defaults", () => {
    const s = storyInputSchema.parse(validStory);
    expect(s).toMatchObject({ excerpt: null, tripId: null, keepPhotoIds: [], newPhotos: [], destinationIds: [], poiIds: [] });
    expect(richTextToPlain(s.body).length).toBeGreaterThanOrEqual(STORY_LIMITS.bodyMinChars);
  });

  it("needs a real story, not a few lines", () => {
    const res = storyInputSchema.safeParse({ ...validStory, body: rt.doc(rt.p("Lovely trip.")) });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.path).toEqual(["body"]);
  });

  it("cleans the body before checking it, so a stray mark doesn't fail the story", () => {
    const body = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: longText, marks: [{ type: "strike" }] }] }],
    };
    expect(storyInputSchema.safeParse({ ...validStory, body }).success).toBe(true);
  });

  it("refuses trips that end before they start", () => {
    const res = storyInputSchema.safeParse({ ...validStory, tripStart: "2026-10-05", tripEnd: "2026-10-01" });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.path).toEqual(["tripEnd"]);
  });

  it("rejects fields the author may not set", () => {
    expect(storyInputSchema.safeParse({ ...validStory, slug: "my-slug" }).success).toBe(false);
    expect(storyInputSchema.safeParse({ ...validStory, status: "approved" }).success).toBe(false);
  });
});
