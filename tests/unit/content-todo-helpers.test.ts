import { describe, expect, it } from "vitest";
import { collectTodos, hasTodo, parseTodo, todo, verifiedPart } from "@/lib/content/todo";

describe("TODO-VERIFY helpers", () => {
  it("parses bracketed placeholders anywhere in a sentence", () => {
    const value = `By ferry. ${todo("operators")} Book early.`;
    expect(parseTodo(value)).toEqual([
      { kind: "text", text: "By ferry. " },
      { kind: "todo", note: "operators" },
      { kind: "text", text: " Book early." },
    ]);
    expect(verifiedPart(value)).toBe("By ferry. Book early.");
  });

  it("treats an unbracketed placeholder as running to the end", () => {
    expect(parseTodo("Open daily. TODO-VERIFY: closing day")).toEqual([
      { kind: "text", text: "Open daily. " },
      { kind: "todo", note: "closing day" },
    ]);
  });

  it("returns null for values with nothing verified", () => {
    expect(verifiedPart(todo("entry fee"))).toBeNull();
    expect(verifiedPart("")).toBeNull();
    expect(verifiedPart("Free entry")).toBe("Free entry");
  });

  it("drops a label whose value is a placeholder", () => {
    // Shown alone, "Indian citizens:" would be a heading with nothing under it.
    expect(verifiedPart(`Indian citizens: ${todo("permit rules")}`)).toBeNull();
    expect(verifiedPart(`Ferries run daily. Fares: ${todo("fares")}`)).toBe("Ferries run daily.");
    expect(verifiedPart(`Fares: ${todo("fares")} Book early.`)).toBe("Book early.");
    // A label with a verified value before the placeholder is kept.
    expect(verifiedPart(`Timings: 9 am to 5 pm ${todo("confirm")}`)).toBe("Timings: 9 am to 5 pm");
    // A colon not followed by a placeholder is ordinary text.
    expect(verifiedPart(`Two options: ferry or flight. ${todo("fares")}`)).toBe("Two options: ferry or flight.");
  });

  it("collects notes from nested data", () => {
    const data = { rows: [{ label: "Fee", value: todo("fee") }, { label: "Area", value: `North ${todo("exact area")}` }] };
    expect(collectTodos(data)).toEqual(["fee", "exact area"]);
    expect(hasTodo(JSON.stringify(data))).toBe(true);
  });
});
