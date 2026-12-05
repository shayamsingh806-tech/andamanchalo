/**
 * Broken-link check (spec Phase 8). Crawls a running server the way a
 * visitor or search engine would and reports every internal link, image,
 * script, stylesheet and #anchor that doesn't resolve.
 *
 *   npm run build && npm run start          (in one terminal)
 *   npm run check:links                     (in another)
 *   npm run check:links -- --base https://preview-url.example --external
 *
 * - Starts from the home page and every URL in the sitemaps, then follows
 *   internal <a href> links (it never crawls into /admin, /account or /api,
 *   only checks that those links answer).
 * - Every internal URL must end in a 2xx after at most a few redirects.
 *   Links that go through a redirect are listed so they can point straight
 *   at the final page.
 * - A link to #anchor must have a matching id on the target page.
 * - Absolute links to the site's own origin (NEXT_PUBLIC_SITE_URL, e.g.
 *   canonical tags) are checked against --base instead.
 * - External links are only counted unless --external is passed; then each
 *   is requested once. 404/410 fail the check, other failures (bot blocks,
 *   timeouts) are listed for a manual look.
 *
 * Read-only: GET and HEAD requests only, a few at a time.
 */
import { Parser } from "htmlparser2";
import { existsSync } from "node:fs";

// Only for NEXT_PUBLIC_SITE_URL (to map canonical links onto --base).
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const base = new URL(arg("base") ?? "http://localhost:3000").origin;
const siteOrigin = (() => {
  try {
    return new URL(arg("site") ?? process.env.NEXT_PUBLIC_SITE_URL ?? base).origin;
  } catch {
    return base;
  }
})();
const checkExternal = process.argv.includes("--external");
const MAX_PAGES = Number(arg("max") ?? 3000);
const CONCURRENCY = 6;
const MAX_REDIRECTS = 5;
const NO_CRAWL = /^\/(admin|account|api|auth)(\/|$)/;
const SKIP_SCHEMES = /^(mailto|tel|sms|javascript|data|blob|whatsapp|geo):/i;

interface Ref {
  from: string;
  kind: "link" | "asset";
}
interface Result {
  status: number; // 0 = network error
  finalUrl: string;
  hops: number;
  html: string | null;
  error?: string;
}

const refs = new Map<string, Ref[]>(); // internal URL (no hash) → where it's used
const external = new Map<string, Set<string>>(); // external URL → pages
const fragments = new Map<string, Map<string, Set<string>>>(); // page URL → fragment → pages linking to it
const results = new Map<string, Promise<Result>>();
const ids = new Map<string, Set<string>>(); // page URL → ids/names on it
const crawled = new Set<string>();

/** Internal URL on `base` (site-origin links mapped to it), or null if external. */
function internal(raw: string, pageUrl: string): URL | null {
  const url = new URL(raw, pageUrl);
  if (url.origin === siteOrigin && siteOrigin !== base) return new URL(url.pathname + url.search + url.hash, base);
  return url.origin === base ? url : null;
}

async function request(url: string): Promise<Result> {
  let current = url;
  for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
    let res: Response;
    try {
      res = await fetch(current, { redirect: "manual", headers: { "user-agent": "andaman-chalo-link-check" }, signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      return { status: 0, finalUrl: current, hops, html: null, error: (e as Error).message };
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, current).href;
      continue;
    }
    if (res.status === 429 && hops === 0) {
      await new Promise((r) => setTimeout(r, 2000));
      return request(url);
    }
    const html = (res.headers.get("content-type") ?? "").includes("text/html") ? await res.text() : null;
    if (html == null) await res.body?.cancel();
    return { status: res.status, finalUrl: current, hops, html };
  }
  return { status: 0, finalUrl: current, hops: MAX_REDIRECTS, html: null, error: "too many redirects" };
}

const check = (url: string) => {
  if (!results.has(url)) results.set(url, request(url));
  return results.get(url)!;
};

function addRef(raw: string | undefined, pageUrl: string, kind: Ref["kind"]) {
  const value = raw?.trim();
  if (!value || SKIP_SCHEMES.test(value) || (value.startsWith("#") && kind === "asset")) return;
  let url: URL | null;
  try {
    url = internal(value, pageUrl);
    if (!url) {
      const ext = new URL(value, pageUrl);
      if (ext.protocol === "http:" || ext.protocol === "https:") {
        ext.hash = "";
        (external.get(ext.href) ?? external.set(ext.href, new Set()).get(ext.href)!).add(pageUrl);
      }
      return;
    }
  } catch {
    (refs.get(value) ?? refs.set(value, []).get(value)!).push({ from: pageUrl, kind });
    return;
  }
  if (url.hash.length > 1 && kind === "link") {
    const target = new URL(url.pathname + url.search, base).href;
    const byFragment = fragments.get(target) ?? fragments.set(target, new Map()).get(target)!;
    const frag = decodeURIComponent(url.hash.slice(1));
    (byFragment.get(frag) ?? byFragment.set(frag, new Set()).get(frag)!).add(pageUrl);
  }
  url.hash = "";
  (refs.get(url.href) ?? refs.set(url.href, []).get(url.href)!).push({ from: pageUrl, kind });
}

/** Records links, assets and ids found in one page's HTML. */
function scan(pageUrl: string, html: string) {
  const pageIds = new Set<string>();
  let baseHref = pageUrl;
  const parser = new Parser({
    onopentag(name, a) {
      if (a.id) pageIds.add(a.id);
      if (name === "a" && a.name) pageIds.add(a.name);
      if (name === "base" && a.href) baseHref = new URL(a.href, pageUrl).href;
      if (name === "a" || name === "area") addRef(a.href, baseHref, "link");
      if (name === "link" && a.href) {
        const rel = (a.rel ?? "").toLowerCase();
        // preconnect/dns-prefetch name origins, not documents.
        if (!/preconnect|dns-prefetch/.test(rel)) addRef(a.href, baseHref, /canonical|alternate|next|prev/.test(rel) ? "link" : "asset");
      }
      if ((name === "img" || name === "script" || name === "iframe" || name === "video" || name === "audio" || name === "source") && a.src) {
        addRef(a.src, baseHref, "asset");
      }
      if ((name === "img" || name === "source") && a.srcset) {
        for (const candidate of a.srcset.split(",")) addRef(candidate.trim().split(/\s+/)[0], baseHref, "asset");
      }
      if (name === "meta" && /^(og:image|twitter:image|og:url)$/.test(a.property ?? a.name ?? "")) addRef(a.content, baseHref, "asset");
    },
  });
  parser.write(html);
  parser.end();
  ids.set(pageUrl, pageIds);
}

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);

async function getText(url: string): Promise<string> {
  const res = await fetch(url).catch((e: Error) => {
    throw new Error(`${url}: ${e.message}. Is the server running? (npm run start, then --base <url>)`);
  });
  if (!res.ok) throw new Error(`${url} answered ${res.status}.`);
  return res.text();
}

/** The home page plus every page in the sitemaps. */
async function seeds(): Promise<string[]> {
  const out = new Set([`${base}/`]);
  for (const file of locs(await getText(`${base}/sitemap.xml`))) {
    const fileUrl = internal(file, base)?.href;
    if (!fileUrl) continue;
    for (const loc of locs(await getText(fileUrl))) {
      const page = internal(loc, base);
      if (page) out.add(page.href);
    }
  }
  return [...out];
}

/** Runs `fn` over `items` with at most `limit` in flight. */
async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]!);
  }));
}

const start = Date.now();
let queue = await seeds();
for (const s of queue) (refs.get(s) ?? refs.set(s, []).get(s)!).push({ from: "(sitemap)", kind: "link" });

while (queue.length && crawled.size < MAX_PAGES) {
  const batch = queue.filter((u) => !crawled.has(u)).slice(0, MAX_PAGES - crawled.size);
  batch.forEach((u) => crawled.add(u));
  await pool(batch, CONCURRENCY, async (url) => {
    const res = await check(url);
    if (res.html && res.status === 200 && new URL(res.finalUrl).origin === base) scan(url, res.html);
  });
  // Next round: internal pages linked from what we just read.
  queue = [...refs]
    .filter(([url, from]) => !crawled.has(url) && from.some((r) => r.kind === "link") && !NO_CRAWL.test(new URL(url).pathname))
    .map(([url]) => url);
}

// Everything referenced but not crawled (assets, /admin links, …) still gets checked.
await pool([...refs.keys()].filter((u) => !results.has(u) && /^https?:/.test(u)), CONCURRENCY, async (u) => {
  await check(u);
});

const errors: string[] = [];
const notes: string[] = [];
const where = (list: Ref[] | Set<string>) => {
  const pages = [...new Set([...list].map((r) => (typeof r === "string" ? r : r.from)))].map((p) => p.replace(base, "") || "/");
  return `${pages.slice(0, 3).join(", ")}${pages.length > 3 ? ` and ${pages.length - 3} more` : ""}`;
};
const short = (u: string) => u.replace(base, "");

for (const [url, from] of refs) {
  if (!/^https?:/.test(url)) {
    errors.push(`malformed URL "${url}" on ${where(from)}`);
    continue;
  }
  const res = await results.get(url);
  if (!res) continue;
  if (res.status === 0 || res.status >= 400) {
    errors.push(`${short(url)} → ${res.status || res.error} (linked from ${where(from)})`);
  } else if (res.hops > 0 && from.some((r) => r.kind === "link" && r.from !== "(sitemap)") && !NO_CRAWL.test(new URL(url).pathname)) {
    notes.push(`${short(url)} redirects to ${short(res.finalUrl)} (linked from ${where(from)})`);
  }
}

for (const [page, byFragment] of fragments) {
  const res = await results.get(page);
  if (!res || res.status !== 200 || !ids.has(page)) continue;
  for (const [frag, from] of byFragment) {
    if (!ids.get(page)!.has(frag)) errors.push(`${short(page)}#${frag}: no element with that id (linked from ${where(from)})`);
  }
}

let externalSummary = `${external.size} external URLs found (not checked; pass --external to check them).`;
if (checkExternal) {
  const failures: string[] = [];
  await pool([...external.keys()], 4, async (url) => {
    let status = 0;
    let error = "";
    for (const method of ["HEAD", "GET"]) {
      try {
        const res = await fetch(url, { method, redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (link check)" }, signal: AbortSignal.timeout(15_000) });
        status = res.status;
        await res.body?.cancel();
        if (status < 400 || (status !== 405 && status !== 403 && status !== 501)) break;
      } catch (e) {
        error = (e as Error).message;
      }
    }
    if (status === 404 || status === 410) errors.push(`external ${url} → ${status} (on ${where(external.get(url)!)})`);
    else if (status === 0 || status >= 400) failures.push(`${url} → ${status || error} (on ${where(external.get(url)!)})`);
  });
  externalSummary = `${external.size} external URLs checked.`;
  if (failures.length) notes.push(...failures.map((f) => `external, check by hand: ${f}`));
}

console.log(
  `Crawled ${crawled.size} pages and checked ${results.size} internal URLs on ${base} in ${Math.round((Date.now() - start) / 1000)}s. ${externalSummary}`,
);
if (crawled.size >= MAX_PAGES) notes.push(`stopped after ${MAX_PAGES} pages (--max); some pages weren't crawled`);
if (notes.length) console.log(`\n${notes.length} note(s):\n${notes.map((n) => `  - ${n}`).join("\n")}`);
if (errors.length) {
  console.error(`\n${errors.length} broken link(s):\n${errors.map((e) => `  - ${e}`).join("\n")}`);
  process.exit(1);
}
console.log("\nNo broken links.");
