/**
 * Read-only helpers over the `next build` output, shared by the post-build
 * checks (check-static, check-schema). They never start a server.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// npm scripts run from the project root.
export const root = process.cwd();
const appDir = path.join(root, ".next/server/app");
const manifestFile = path.join(root, ".next/prerender-manifest.json");

interface PrerenderRoute {
  response?: string;
  compute?: string;
}

let routes: Record<string, PrerenderRoute> | null = null;

/** Exits with a hint when there is no build to read. */
export function requireBuild(): void {
  if (!existsSync(manifestFile)) {
    console.error("No build output found. Run `npm run build` first.");
    process.exit(1);
  }
}

function prerendered(): Record<string, PrerenderRoute> {
  routes ??= JSON.parse(readFileSync(manifestFile, "utf8")).routes as Record<string, PrerenderRoute>;
  return routes;
}

/** Prerendered in full at build time, with nothing computed per request. */
export const isStatic = (route: string) => prerendered()[route]?.response === "complete" && prerendered()[route]?.compute === "static";

/** The prerendered body of a non-page route (robots.txt, sitemaps, …). */
export const routeBody = (route: string) => readFileSync(path.join(appDir, `${route}.body`), "utf8");

/** Paths listed in a sitemap or sitemap index. */
export const locPaths = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);

/**
 * Every page listed in the sitemaps. `problems` collects sitemap files that
 * weren't prerendered, for callers that report them.
 */
export function sitemapPages(problems: string[] = []): string[] {
  const files = locPaths(routeBody("/sitemap.xml"));
  if (files.length === 0) problems.push("/sitemap.xml: lists no sitemap files");
  const pages: string[] = [];
  for (const file of files) {
    if (!isStatic(file)) {
      problems.push(`${file}: sitemap file not prerendered as static`);
      continue;
    }
    pages.push(...locPaths(routeBody(file)));
  }
  return pages;
}

/** The prerendered HTML for a page path, or null if there isn't one. */
export function pageHtml(page: string): string | null {
  const file = path.join(appDir, `${page === "/" ? "/index" : page}.html`);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}
