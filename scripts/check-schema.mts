/**
 * Structured-data validation against schema.org and Google's rich-result
 * rules (spec §14: "All JSON-LD passes Google's Rich Results Test and the
 * Schema.org validator"). Run after `next build`; reads only the build
 * output.
 *
 *   npm run build && npm run check:schema
 *
 * check:static already checks every JSON-LD block against our own zod
 * schemas (lib/seo/jsonld.ts). Those schemas live next to the code that
 * builds the JSON-LD, so they can't catch a misunderstanding of the
 * vocabulary itself. This check is independent of our code:
 * - it extracts structured data from each prerendered page the way a
 *   crawler does (@marbec/web-auto-extractor);
 * - it runs Adobe's open-source validator (@adobe/structured-data-validator)
 *   with the official schema.org vocabulary: every type must exist and every
 *   property must belong to its type;
 * - the same validator applies Google's required and recommended properties
 *   for the rich-result types it knows (BreadcrumbList, Review, Rating,
 *   AggregateRating, Organization, Person, ImageObject, ListItem, …).
 *
 * Errors, and properties schema.org doesn't define, fail the check. Missing
 * recommended properties are listed as warnings.
 *
 * The vocabulary is downloaded from schema.org on first use and cached in
 * node_modules/.cache/schemaorg (`--refresh` downloads it again). Offline,
 * point SCHEMAORG_JSONLD at a saved copy of schemaorg-all-https.jsonld.
 *
 * Google's own Rich Results Test is the final word for search features; see
 * README → "Check structured data" for the manual spot checks.
 */
import WebAutoExtractor from "@marbec/web-auto-extractor";
import Validator from "@adobe/structured-data-validator";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pageHtml, requireBuild, root, sitemapPages } from "./lib/build-output";

const VOCABULARY_URL = "https://schema.org/version/latest/schemaorg-all-https.jsonld";
const cacheFile = path.join(root, "node_modules/.cache/schemaorg/schemaorg-all-https.jsonld");

interface Issue {
  issueMessage: string;
  severity: "ERROR" | "WARNING";
  errorType?: string;
  rootType?: string;
  path?: Array<{ type?: string; property?: string; index?: number }>;
  fieldNames?: string[];
}

async function vocabulary(): Promise<unknown> {
  const local = process.env.SCHEMAORG_JSONLD;
  if (local) return JSON.parse(readFileSync(local, "utf8"));
  if (existsSync(cacheFile) && !process.argv.includes("--refresh")) return JSON.parse(readFileSync(cacheFile, "utf8"));

  console.log(`Downloading the schema.org vocabulary from ${VOCABULARY_URL} …`);
  const res = await fetch(VOCABULARY_URL, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`schema.org returned HTTP ${res.status}. Set SCHEMAORG_JSONLD to a local copy to check offline.`);
  const text = await res.text();
  const parsed = JSON.parse(text) as { "@graph"?: unknown[] };
  if (!Array.isArray(parsed["@graph"]) || parsed["@graph"].length < 1000) throw new Error("The schema.org download doesn't look like the vocabulary.");
  mkdirSync(path.dirname(cacheFile), { recursive: true });
  writeFileSync(cacheFile, text);
  return parsed;
}

/** "BreadcrumbList > itemListElement[2] (ListItem)" */
function where(issue: Issue): string {
  const parts = (issue.path ?? []).map((p, i) => {
    const name = i === 0 ? (p.type ?? issue.rootType ?? "?") : (p.property ?? "?");
    const index = i > 0 && p.index != null ? `[${p.index}]` : "";
    const type = i > 0 && p.type ? ` (${p.type})` : "";
    return `${name}${index}${type}`;
  });
  return parts.join(" > ") || (issue.rootType ?? "structured data");
}

requireBuild();
const problems: string[] = [];
const pages = sitemapPages(problems);
const validator = new Validator(await vocabulary());
const extractor = new WebAutoExtractor({ addLocation: false, embedSource: false });

const errors: string[] = [...problems];
const warnings = new Map<string, Set<string>>(); // message → pages
const typesSeen = new Map<string, number>();
let items = 0;

for (const page of pages) {
  const html = pageHtml(page);
  if (html == null) {
    errors.push(`${page}: prerendered HTML file not found`);
    continue;
  }
  const data = extractor.parse(html);
  for (const [type, list] of Object.entries(data.jsonld ?? {})) {
    typesSeen.set(type, (typesSeen.get(type) ?? 0) + (list as unknown[]).length);
    items += (list as unknown[]).length;
  }
  const issues = (await validator.validate(data)) as Issue[];
  for (const issue of issues) {
    const message = `${where(issue)}: ${issue.issueMessage}`;
    // A property schema.org doesn't define is a mistake in our markup, so it
    // fails the check even though the validator calls it a warning.
    if (issue.severity === "ERROR" || issue.errorType === "schemaOrg") errors.push(`${page}: ${message}`);
    else (warnings.get(message) ?? warnings.set(message, new Set()).get(message)!).add(page);
  }
  if (Object.keys(data.microdata ?? {}).length || Object.keys(data.rdfa ?? {}).length) {
    errors.push(`${page}: has microdata or RDFa; this site only uses JSON-LD`);
  }
}

const types = [...typesSeen].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ×${n}`);
console.log(`Checked ${items} structured-data items on ${pages.length} pages against schema.org (vocabulary ${new Date(statSync(process.env.SCHEMAORG_JSONLD ?? cacheFile).mtime).toISOString().slice(0, 10)}).`);
console.log(`Types: ${types.join(", ")}`);

if (warnings.size) {
  console.log(`\n${warnings.size} recommendation(s) (not required, but Google may show more with them):`);
  for (const [message, onPages] of warnings) {
    const list = [...onPages];
    console.log(`  - ${message} (${list.length} page${list.length === 1 ? "" : "s"}, e.g. ${list[0]})`);
  }
}
if (errors.length) {
  console.error(`\n${errors.length} problem(s):\n${errors.map((e) => `  - ${e}`).join("\n")}`);
  process.exit(1);
}
console.log("\nAll structured data is valid schema.org and meets Google's required properties.");
