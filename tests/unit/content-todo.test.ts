import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultSeed } from "@/content/seed";
import { replaceGenerated, seedTodoMarkdown } from "@/content/seed/todo-report";
import { business, isTodo } from "@/lib/site";

const contentTodo = readFileSync(path.resolve(import.meta.dirname, "../../CONTENT_TODO.md"), "utf8");

describe("CONTENT_TODO.md", () => {
  it("lists every business placeholder in lib/site.ts", () => {
    const missing = Object.entries(business)
      .filter(([, value]) => typeof value === "string" && isTodo(value))
      .map(([key]) => `business.${key}`)
      .filter((ref) => !contentTodo.includes(`\`${ref}\``));
    expect(missing).toEqual([]);
  });

  it("lists every placeholder in the seed (if this fails, run: npm run content:todo)", () => {
    expect(replaceGenerated(contentTodo, seedTodoMarkdown(defaultSeed))).toBe(contentTodo);
  });
});
