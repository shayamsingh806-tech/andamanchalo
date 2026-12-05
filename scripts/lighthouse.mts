/**
 * Lighthouse report (spec Phase 8; §5 and §14: "Lighthouse mobile ≥ 95 on
 * home, a place page and a things-to-do page" in Performance, Accessibility,
 * Best Practices and SEO).
 *
 *   npm run build && npm run start          (in one terminal)
 *   npm run lighthouse                      (in another)
 *   npm run lighthouse -- --base https://preview-url.example --desktop --runs 3
 *
 * Audits a home page, a place page, a things-to-do page, an attraction, an
 * itinerary and a guide (the first of each in the sitemaps) with Lighthouse's
 * mobile preset: simulated mid-range phone on a slow 4G connection. With
 * --runs N each page is audited N times and the median performance run is
 * kept, because performance scores move a few points between runs.
 *
 * Writes an HTML report per page and a summary to reports/lighthouse/
 * (git-ignored). Fails when a page the spec names (home, place,
 * things-to-do) scores below --min (default 95) in any category on mobile.
 *
 * Uses the Google Chrome installed on this machine (or CHROME_PATH). Scores
 * from a laptop against `next start` are a guide, not the live numbers: the
 * real site runs behind a CDN. Re-run against the production URL after
 * launch, and watch the field data in Search Console → Core Web Vitals.
 */
import * as chromeLauncher from "chrome-launcher";
import lighthouse, { desktopConfig, type Flags, type RunnerResult } from "lighthouse";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const base = new URL(arg("base") ?? "http://localhost:3000").origin;
const runs = Math.max(1, Number(arg("runs") ?? 1));
const min = Number(arg("min") ?? 95);
const withDesktop = process.argv.includes("--desktop");
const outDir = path.join(process.cwd(), "reports/lighthouse");

const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"] as const;
type Category = (typeof CATEGORIES)[number];
const LABELS: Record<Category, string> = { performance: "Perf", accessibility: "A11y", "best-practices": "Best pr.", seo: "SEO" };

/** Pages to audit: [label, path pattern, required by the spec]. */
const PAGES: Array<[string, RegExp, boolean]> = [
  ["Home", /^\/$/, true],
  ["Place", /^\/destinations\/[^/]+\/[^/]+\/[^/]+$/, true],
  ["Things to do", /^\/things-to-do\/[^/]+$/, true],
  ["Attraction", /^\/attractions\/[^/]+$/, false],
  ["Itinerary", /^\/itineraries\/[^/]+$/, false],
  ["Guide", /^\/guides\/[^/]+$/, false],
];

async function sitemapPaths(): Promise<string[]> {
  const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  const get = async (p: string) => {
    const res = await fetch(`${base}${p}`).catch((e: Error) => {
      throw new Error(`${base}${p}: ${e.message}. Is the server running? (npm run start, then --base <url>)`);
    });
    if (!res.ok) throw new Error(`${base}${p} answered ${res.status}`);
    return res.text();
  };
  const out = ["/"];
  for (const file of locs(await get("/sitemap.xml"))) out.push(...locs(await get(file)));
  return out;
}

interface Row {
  label: string;
  path: string;
  formFactor: "mobile" | "desktop";
  required: boolean;
  scores: Record<Category, number>;
  metrics: { lcp: number; cls: number; tbt: number; fcp: number };
  /** Audits that lost points: "category: title". */
  misses: string[];
  report: string;
}

const pct = (n: number | null | undefined) => Math.round((n ?? 0) * 100);

async function audit(port: number, url: string, formFactor: Row["formFactor"]): Promise<RunnerResult> {
  const flags: Flags = { port, output: "html", logLevel: "error", onlyCategories: [...CATEGORIES] };
  const result = await lighthouse(url, flags, formFactor === "desktop" ? desktopConfig : undefined);
  if (!result) throw new Error(`Lighthouse returned nothing for ${url}`);
  if (result.lhr.runtimeError) throw new Error(`${url}: ${result.lhr.runtimeError.message}`);
  return result;
}

const all = await sitemapPaths();

// Previews and local builds send noindex (lib/security-headers.ts), which
// caps the SEO score. Measure SEO on a production-mode build.
const homeHtml = await (await fetch(`${base}/`)).text();
const noindex = /<meta name="robots" content="[^"]*noindex/.test(homeHtml);
if (noindex) {
  console.warn(
    "This server sends noindex (not a production build), so SEO scores are capped and aren't counted.\n" +
      "For real SEO scores: SITE_ENV=production ALLOW_LAUNCH_PLACEHOLDERS=1 npm run build, then npm run start.\n",
  );
}
const counted = (c: Category) => !(noindex && c === "seo");
const targets = PAGES.flatMap(([label, pattern, required]) => {
  const found = all.find((p) => pattern.test(p));
  if (!found) console.warn(`No ${label.toLowerCase()} page in the sitemaps; skipping it.`);
  return found ? [{ label, path: found, required }] : [];
});

const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const runDir = path.join(outDir, stamp);
mkdirSync(runDir, { recursive: true });

const chrome = await chromeLauncher.launch({ chromeFlags: ["--headless=new", "--no-first-run", "--disable-extensions"] });
const rows: Row[] = [];
try {
  for (const formFactor of withDesktop ? (["mobile", "desktop"] as const) : (["mobile"] as const)) {
    for (const t of targets) {
      const attempts: RunnerResult[] = [];
      for (let i = 0; i < runs; i++) attempts.push(await audit(chrome.port, `${base}${t.path}`, formFactor));
      // Median by performance score: other categories don't vary between runs.
      attempts.sort((a, b) => (a.lhr.categories.performance?.score ?? 0) - (b.lhr.categories.performance?.score ?? 0));
      const pick = attempts[Math.floor(attempts.length / 2)]!;
      const file = `${t.label.toLowerCase().replace(/\W+/g, "-")}-${formFactor}.html`;
      writeFileSync(path.join(runDir, file), pick.report as string);
      const a = pick.lhr.audits;
      rows.push({
        ...t,
        formFactor,
        scores: Object.fromEntries(CATEGORIES.map((c) => [c, pct(pick.lhr.categories[c]?.score)])) as Record<Category, number>,
        metrics: {
          lcp: a["largest-contentful-paint"]?.numericValue ?? 0,
          cls: a["cumulative-layout-shift"]?.numericValue ?? 0,
          tbt: a["total-blocking-time"]?.numericValue ?? 0,
          fcp: a["first-contentful-paint"]?.numericValue ?? 0,
        },
        misses: CATEGORIES.flatMap((c) =>
          (pick.lhr.categories[c]?.auditRefs ?? [])
            .filter((ref) => ref.weight > 0 && (a[ref.id]?.score ?? 1) < 1)
            .map((ref) => `${LABELS[c]}: ${a[ref.id]!.title}`),
        ),
        report: path.relative(process.cwd(), path.join(runDir, file)),
      });
      const r = rows.at(-1)!;
      console.log(`${formFactor.padEnd(7)} ${t.label.padEnd(13)} ${CATEGORIES.map((c) => `${LABELS[c]} ${r.scores[c]}`).join("  ")}  ${t.path}`);
    }
  }
} finally {
  await chrome.kill();
}

const failures = rows.filter((r) => r.formFactor === "mobile" && r.required && CATEGORIES.some((c) => counted(c) && r.scores[c] < min));
const misses = new Map<string, string[]>();
for (const r of rows) for (const m of r.misses) (misses.get(m) ?? misses.set(m, []).get(m)!).push(`${r.label} (${r.formFactor})`);
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const table = [
  `| Page | Device | ${CATEGORIES.map((c) => LABELS[c]).join(" | ")} | LCP | CLS | TBT | Path |`,
  `| --- | --- | ${CATEGORIES.map(() => "---:").join(" | ")} | ---: | ---: | ---: | --- |`,
  ...rows.map(
    (r) =>
      `| ${r.label}${r.required ? " *" : ""} | ${r.formFactor} | ${CATEGORIES.map((c) => r.scores[c]).join(" | ")} | ${secs(r.metrics.lcp)} | ${r.metrics.cls.toFixed(3)} | ${Math.round(r.metrics.tbt)} ms | \`${r.path}\` |`,
  ),
].join("\n");
const summary = `# Lighthouse report

Run ${new Date().toISOString()} against ${base}, Lighthouse ${(await import("lighthouse/package.json", { with: { type: "json" } })).default.version}, ${runs} run(s) per page (median performance kept).
Mobile uses Lighthouse's default mobile preset (simulated slow 4G, 4× CPU slowdown).
\\* = page the spec requires to score at least ${min} in every category on mobile.
${noindex ? "\n**SEO not counted:** this server sent noindex (not a production build), which caps the SEO score.\n" : ""}
${table}

## Audits that lost points

${misses.size ? [...misses].map(([m, on]) => `- ${m}: ${on.join(", ")}`).join("\n") : "None."}

Lab metrics: LCP = Largest Contentful Paint, CLS = Cumulative Layout Shift, TBT = Total Blocking Time (Lighthouse's lab stand-in for INP).
HTML reports: ${path.relative(process.cwd(), runDir)}/
`;
writeFileSync(path.join(runDir, "summary.md"), summary);
writeFileSync(path.join(outDir, "latest.md"), summary);
console.log(`\nReports and summary: ${path.relative(process.cwd(), runDir)}/`);

if (failures.length) {
  console.error(`\n${failures.length} required page(s) below ${min} on mobile:`);
  for (const f of failures) {
    console.error(`  - ${f.label} (${f.path}): ${CATEGORIES.filter((c) => counted(c) && f.scores[c] < min).map((c) => `${LABELS[c]} ${f.scores[c]}`).join(", ")}`);
  }
  process.exit(1);
}
console.log(`Home, place and things-to-do pages score ${min}+ on mobile in ${noindex ? "every category except SEO (not counted, see above)" : "every category"}.`);
