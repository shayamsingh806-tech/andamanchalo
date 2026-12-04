import { describe, expect, it } from "vitest";
import { ANDAMAN_REGION_PATH, andamanPlace, routes, safeNextPath } from "@/lib/routes";

describe("safeNextPath", () => {
  it.each([
    ["/account", "/account"],
    ["/account/trips?tab=saved#top", "/account/trips?tab=saved#top"],
    ["/destinations/india/andaman-and-nicobar-islands", "/destinations/india/andaman-and-nicobar-islands"],
    ["/search?q=scuba%20diving", "/search?q=scuba%20diving"],
  ])("keeps same-origin path %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    ["https://evil.example/phish"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["\\\\evil.example"],
    ["javascript:alert(1)"],
    ["account"],
    ["/acc\u0000ount"],
    ["/acc\nount"],
    ["/a\\b"],
    [""],
    ["/" + "a".repeat(600)],
  ])("rejects %j", (input) => {
    expect(safeNextPath(input, "/fallback")).toBe("/fallback");
  });

  it("rejects non-strings", () => {
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(undefined, "/account")).toBe("/account");
    expect(safeNextPath(["/account"])).toBe("/");
  });

  it("normalises dot segments without leaving the origin", () => {
    expect(safeNextPath("/a/../../b")).toBe("/b");
  });
});

describe("route builders", () => {
  it("builds nested destination paths", () => {
    expect(routes.destination(["india"])).toBe("/destinations/india");
    expect(andamanPlace("havelock-island")).toBe(
      "/destinations/india/andaman-and-nicobar-islands/havelock-island",
    );
    expect(ANDAMAN_REGION_PATH).toEqual(["india", "andaman-and-nicobar-islands"]);
  });

  it("builds content paths", () => {
    expect(routes.activity("havelock-island", "scuba-diving")).toBe("/things-to-do/havelock-island/scuba-diving");
    expect(routes.attraction("radhanagar-beach")).toBe("/attractions/radhanagar-beach");
    expect(routes.guide("andaman-permits")).toBe("/guides/andaman-permits");
    expect(routes.itinerary("5-days")).toBe("/itineraries/5-days");
    expect(routes.story("my-trip-1a2b3c")).toBe("/stories/my-trip-1a2b3c");
    expect(routes.sharedTrip("AbCdEfGhIjKlMnOp")).toBe("/trip/AbCdEfGhIjKlMnOp");
  });
});
