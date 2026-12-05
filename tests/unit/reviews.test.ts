import { describe, expect, it } from "vitest";
import {
  AUTO_APPROVE_MAX_RISK,
  autoApproveSettingSchema,
  combineScreen,
  DUPLICATE_SIMILARITY,
  eligibleForAutoApprove,
  mockVerdict,
  screenText,
  type StoredScreen,
} from "@/lib/reviews/screen-rules";
import {
  ASPECTS_FOR,
  parseReviewQuery,
  parseTargetParam,
  REVIEW_LIMITS,
  reviewInputSchema,
  reviewQueryParams,
  targetKey,
  uploadedPhotoSchema,
} from "@/lib/reviews/schema";
import { routes } from "@/lib/routes";

const UID = "11111111-1111-4111-8111-111111111111";
const POI = "22222222-2222-4222-8222-222222222222";

const goodReview = {
  target: { type: "poi", id: POI },
  rating: 2,
  title: "Crowded but beautiful",
  body: "The water was clear in the morning but by noon it was very crowded and the toilets were closed.",
  visitedMonth: "2026-11",
  travellerType: "couple",
};

describe("review text screen (deterministic rules)", () => {
  it("passes an ordinary negative review untouched", () => {
    expect(screenText(goodReview.body)).toEqual({ flags: [], matches: [] });
  });

  it("flags links, emails, phone numbers and profanity, with what matched", () => {
    const s = screenText("Book at cheapferries.in or mail me at raj@example.com, call +91 98765 43210. Total shit.");
    expect(s.flags).toEqual(expect.arrayContaining(["link", "email", "phone", "profanity"]));
    expect(s.matches).toEqual(expect.arrayContaining(["cheapferries.in", "raj@example.com", "shit"]));
  });

  it("does not report an email address as a link too", () => {
    expect(screenText("write to raj@example.com").flags).toEqual(["email"]);
  });

  it("ignores links to our own site", () => {
    expect(screenText("See https://andamanchalo.example/guides/ferries", "andamanchalo.example").flags).toEqual([]);
  });

  it("flags text that is mostly capital letters, but not short shouts", () => {
    expect(screenText("THIS WAS THE WORST TRIP EVER AND NOBODY HELPED US AT ALL").flags).toContain("shouting");
    expect(screenText("WOW, amazing sunset at the beach in the evening.").flags).not.toContain("shouting");
  });
});

describe("combining the screen", () => {
  const base: Omit<StoredScreen, "v" | "screenedAt"> = {
    rules: { flags: [], matches: [] },
    ai: { status: "skipped" },
    duplicates: [],
  };

  it("scores a clean post as zero risk", () => {
    expect(combineScreen(base)).toEqual({ flags: [], risk: 0 });
  });

  it("adds a duplicate flag only for near-copies", () => {
    const near = combineScreen({ ...base, duplicates: [{ id: POI, similarity: DUPLICATE_SIMILARITY, sameAuthor: false }] });
    expect(near.flags).toContain("duplicate");
    const loose = combineScreen({ ...base, duplicates: [{ id: POI, similarity: 0.65, sameAuthor: true }] });
    expect(loose.flags).not.toContain("duplicate");
  });

  it("merges the AI verdict and keeps the highest risk", () => {
    const res = combineScreen({
      rules: { flags: ["link"], matches: ["x.com"] },
      ai: { status: "ok", model: "test", verdict: { ...mockVerdict("fine"), promotional: true, risk: 0.9 } },
      duplicates: [],
    });
    expect(res.flags).toEqual(expect.arrayContaining(["link", "promotional"]));
    expect(res.risk).toBe(0.9);
  });

  it("auto-approves only with a real AI verdict, no flags and low risk", () => {
    const okAi: StoredScreen["ai"] = { status: "ok", model: "test", verdict: mockVerdict(goodReview.body) };
    expect(eligibleForAutoApprove({ ai: okAi }, { flags: [], risk: AUTO_APPROVE_MAX_RISK })).toBe(true);
    expect(eligibleForAutoApprove({ ai: okAi }, { flags: ["link"], risk: 0.1 })).toBe(false);
    expect(eligibleForAutoApprove({ ai: okAi }, { flags: [], risk: AUTO_APPROVE_MAX_RISK + 0.01 })).toBe(false);
    expect(eligibleForAutoApprove({ ai: { status: "timeout" } }, { flags: [], risk: 0 })).toBe(false);
  });

  it("reads the auto-approve setting defensively (off unless set)", () => {
    expect(autoApproveSettingSchema.parse({})).toEqual({ enabled: false, min_trust_level: 3 });
    expect(autoApproveSettingSchema.parse("garbage")).toEqual({ enabled: false, min_trust_level: 3 });
    expect(autoApproveSettingSchema.parse({ enabled: true, min_trust_level: 4 })).toEqual({ enabled: true, min_trust_level: 4 });
  });
});

describe("review input", () => {
  it("accepts a valid review (negative ratings included) and fills defaults", () => {
    const r = reviewInputSchema.parse(goodReview);
    expect(r).toMatchObject({ rating: 2, keepPhotoIds: [], newPhotos: [], aspects: {}, tips: null });
  });

  it("needs at least 50 characters of review text", () => {
    const res = reviewInputSchema.safeParse({ ...goodReview, body: "Too short." });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.path).toEqual(["body"]);
    expect(REVIEW_LIMITS.bodyMin).toBe(50);
  });

  it("caps photos at 6 across kept and new ones", () => {
    const photo = { path: `${UID}/abcdefgh12.webp` };
    const res = reviewInputSchema.safeParse({
      ...goodReview,
      keepPhotoIds: Array.from({ length: 4 }, (_, i) => `33333333-3333-4333-8333-33333333333${i}`),
      newPhotos: [photo, photo, photo],
    });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.path).toEqual(["newPhotos"]);
  });

  it("rejects unknown fields and photo paths outside a user folder", () => {
    expect(reviewInputSchema.safeParse({ ...goodReview, status: "approved" }).success).toBe(false);
    expect(uploadedPhotoSchema.safeParse({ path: "../../etc/passwd.jpg" }).success).toBe(false);
    expect(uploadedPhotoSchema.safeParse({ path: `${UID}/../x.webp` }).success).toBe(false);
    expect(uploadedPhotoSchema.safeParse({ path: `${UID}/abcdefgh12.webp` }).success).toBe(true);
  });

  it("asks about the aspects that fit each kind of place", () => {
    expect(ASPECTS_FOR.activity).toContain("staff");
    expect(ASPECTS_FOR.attraction).not.toContain("staff");
  });
});

describe("review list options and targets", () => {
  it("falls back to defaults for unknown sort, filter or page", () => {
    expect(parseReviewQuery(new URLSearchParams("sort=evil&type=alien&rating=9&page=-2"))).toEqual({
      sort: "recent",
      travellerType: null,
      rating: null,
      page: 1,
    });
  });

  it("round-trips through the API query string", () => {
    const q = { sort: "lowest", travellerType: "family", rating: 1, page: 3 } as const;
    const params = reviewQueryParams({ type: "poi", id: POI }, q);
    expect(params.get("target")).toBe(`poi:${POI}`);
    expect(parseReviewQuery(params)).toEqual(q);
    expect(parseTargetParam(params.get("target"))).toEqual({ type: "poi", id: POI });
  });

  it("parses only well-formed targets", () => {
    expect(parseTargetParam("company")).toEqual({ type: "company" });
    expect(parseTargetParam("guide:abc")).toBeNull();
    expect(parseTargetParam(null)).toBeNull();
  });

  it("keys targets for cache tags and builds write links", () => {
    expect(targetKey({ type: "company" })).toBe("company");
    expect(targetKey({ type: "destination", id: POI })).toBe(POI);
    expect(routes.writeReview({ type: "poi", id: POI })).toBe(`/reviews/write?poi=${POI}`);
    expect(routes.writeReview({ type: "company" })).toBe("/reviews/write?company=1");
  });
});
