/**
 * Rewrites the generated section of CONTENT_TODO.md from the typed seed.
 *
 *   npm run content:todo            update the file
 *   npm run content:todo -- --check exit 1 if it is out of date (CI)
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { defaultSeed } from "../content/seed";
import { replaceGenerated, seedTodoMarkdown } from "../content/seed/todo-report";

const file = path.resolve(import.meta.dirname, "../CONTENT_TODO.md");
const current = readFileSync(file, "utf8");
const next = replaceGenerated(current, seedTodoMarkdown(defaultSeed));

if (process.argv.includes("--check")) {
  if (next !== current) {
    console.error("CONTENT_TODO.md is out of date. Run: npm run content:todo");
    process.exit(1);
  }
  console.log("CONTENT_TODO.md is up to date.");
} else {
  writeFileSync(file, next);
  console.log(next === current ? "CONTENT_TODO.md already up to date." : "CONTENT_TODO.md updated.");
}
