/**
 * Post-build check: every URL in the sitemaps is a fully prerendered page
 * whose HTML works without JavaScript (spec: "content must be present in the
 * HTML on first load"). Run after `next build`; reads only the build output.
 *
 *   npm run build && npm run check:static
 *
 * For each sitemap URL:
 * - prerendered complete and static (nothing rendered per request);
 * - exactly one <h1>, real text inside <main>, nothing shipped in a hidden
 *   streamed segment or left to client-side rendering;
 * - no TODO-VERIFY text anywhere in the HTML;
 * - a canonical link pointing at the URL itself, and an og:image that was
 *   prerendered too;
 * - every JSON-LD block parses and passes its zod schema (lib/seo/jsonld.ts).
 * The SEO files (robots.txt, sitemaps, llms.txt, llms-full.txt, logo) must be
 * prerendered and free of placeholders.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { schemas, type JsonLdType } from "../lib/seo/jsonld";

const root = path.resolve(import.meta.dirname, "..");
const appDir = path.join(root, ".next/server/app");
const manifestFile = path.join(root, ".next/prerender-manifest.json");

if (!existsSync(manifestFile)) {
  console.error("No build output found. Run `npm run build` first.");
  process.exit(1);
}

interface PrerenderRoute {
  response?: string;
  compute?: string;
}
const routes: Record<string, PrerenderRoute> = JSON.parse(readFileSync(manifestFile, "utf8")).routes;

const errors: string[] = [];
const fail = (where: string, message: string) => errors.push(`${where}: ${message}`);

const isStatic = (route: string) => routes[route]?.response === "complete" && routes[route]?.compute === "static";
const body = (route: string) => readFileSync(path.join(appDir, `${route}.body`), "utf8");
const locPaths = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);

/* ---- SEO files ----------------------------------------------------------- */

const SEO_FILES = ["/robots.txt", "/sitemap.xml", "/llms.txt", "/llms-full.txt", "/logo.png"];
for (const file of SEO_FILES) {
  if (!isStatic(file)) fail(file, "not prerendered as static");
}
for (const file of ["/robots.txt", "/sitemap.xml", "/llms.txt", "/llms-full.txt"]) {
  if (isStatic(file) && body(file).includes("TODO-VERIFY")) fail(file, "contains TODO-VERIFY text");
}

/* ---- pages from the sitemaps ------------------------------------------- */

const sitemapFiles = locPaths(body("/sitemap.xml"));
if (sitemapFiles.length === 0) fail("/sitemap.xml", "lists no sitemap files");

const pages: string[] = [];
for (const file of sitemapFiles) {
  if (!isStatic(file)) {
    fail(file, "sitemap file not prerendered as static");
    continue;
  }
  pages.push(...locPaths(body(file)));
}

const KNOWN_TYPES = new Set(Object.keys(schemas));

/** Visible text inside <main>, with scripts, styles and tags removed. */
function mainText(html: string): string {
  const main = html.match(/<main[\s>][\s\S]*<\/main>/)?.[0] ?? "";
  return main
    .replace(/<(script|style|template)[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function checkJsonLd(page: string, html: string): number {
  let count = 0;
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1]!);
    } catch {
      fail(page, "JSON-LD block is not valid JSON");
      continue;
    }
    const items = (data as { "@graph"?: unknown[] })["@graph"] ?? [data];
    for (const item of items) {
      const type = (item as { "@type"?: unknown })["@type"];
      if (typeof type !== "string" || !KNOWN_TYPES.has(type)) {
        fail(page, `JSON-LD with unknown @type ${JSON.stringify(type)}`);
        continue;
      }
      const result = schemas[type as JsonLdType].safeParse(item);
      if (!result.success) {
        const issues = result.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ");
        fail(page, `${type} JSON-LD invalid: ${issues}`);
      }
      count++;
    }
  }
  return count;
}

const MIN_MAIN_TEXT = 150;
let jsonLdBlocks = 0;

for (const page of pages) {
  if (!isStatic(page)) {
    fail(page, "not prerendered as a complete static page");
    continue;
  }
  const htmlFile = path.join(appDir, `${page === "/" ? "/index" : page}.html`);
  if (!existsSync(htmlFile)) {
    fail(page, "prerendered HTML file not found");
    continue;
  }
  const html = readFileSync(htmlFile, "utf8");

  const h1s = html.match(/<h1[\s>]/g)?.length ?? 0;
  if (h1s !== 1) fail(page, `expected one <h1>, found ${h1s}`);

  const text = mainText(html);
  if (text.length < MIN_MAIN_TEXT) fail(page, `only ${text.length} characters of text in <main>`);

  // React streams a finished Suspense boundary into a hidden div when it is
  // outlined, and "<!--$!-->" marks a boundary left to the browser: either
  // way visitors without JavaScript would not see that content.
  if (/<div hidden id="S:/.test(html)) fail(page, "content shipped in a hidden streamed segment");
  if (html.includes("<!--$!-->")) fail(page, "part of the page is rendered only in the browser");
  if (html.includes("<!--$?-->")) fail(page, "a loading fallback is shown in place of content");

  if (html.includes("TODO-VERIFY")) fail(page, "contains TODO-VERIFY text");

  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (!canonical) fail(page, "no canonical link");
  else if (new URL(canonical).pathname !== page) fail(page, `canonical points elsewhere (${canonical})`);

  const ogImage = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  if (!ogImage) fail(page, "no og:image");
  else if (!isStatic(new URL(ogImage.replace(/&amp;/g, "&")).pathname)) fail(page, `og:image not prerendered (${ogImage})`);

  jsonLdBlocks += checkJsonLd(page, html);
}

/* ---- report --------------------------------------------------------------- */

console.log(
  `Checked ${pages.length} pages from ${sitemapFiles.length} sitemaps, ${jsonLdBlocks} JSON-LD items, ${SEO_FILES.length} SEO files.`,
);
if (errors.length > 0) {
  console.error(`\n${errors.length} problem(s):\n${errors.map((e) => `  - ${e}`).join("\n")}`);
  process.exit(1);
}
console.log("All pages are static, readable without JavaScript, and free of placeholders.");
