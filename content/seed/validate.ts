/**
 * Checks the typed seed before any SQL is built: slugs, lengths (mirroring the
 * database CHECK constraints), block data and rich text schemas, and that
 * every itinerary item points at something the seed defines. Throws one
 * error listing every problem.
 */
import { blockDataSchemas, sourceSchema } from "@/lib/content/blocks";
import { richDocSchema } from "@/lib/content/rich-text";
import type { BlockSeed, ContentSeed, DestinationSeed, FaqSeed } from "./types";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function validateSeed(seed: ContentSeed): void {
  const problems: string[] = [];
  const check = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  const len = (where: string, value: string | undefined, min: number, max: number) => {
    if (value === undefined) return;
    check(value.length >= min && value.length <= max, `${where}: length ${value.length} not in ${min}..${max}`);
  };

  const editorial = (where: string, e: {
    slug: string;
    summary?: string;
    quickAnswer?: string;
    body?: unknown;
    blocks?: BlockSeed[];
    faqs?: FaqSeed[];
    sources?: unknown[];
  }) => {
    check(SLUG.test(e.slug), `${where}: invalid slug`);
    len(`${where} summary`, e.summary, 1, 500);
    len(`${where} quickAnswer`, e.quickAnswer, 1, 600);
    if (e.body !== undefined) check(richDocSchema.safeParse(e.body).success, `${where}: invalid rich text body`);
    for (const s of e.sources ?? []) check(sourceSchema.safeParse(s).success, `${where}: invalid source`);
    e.blocks?.forEach((b, i) => {
      const r = blockDataSchemas[b.type].safeParse(b.data);
      check(r.success, `${where} block ${i} (${b.type}): ${r.error?.issues.map((x) => `${x.path.join(".")} ${x.message}`).join("; ")}`);
      len(`${where} block ${i} heading`, b.heading, 1, 200);
    });
    e.faqs?.forEach((f, i) => {
      len(`${where} faq ${i} question`, f.question, 5, 250);
      len(`${where} faq ${i} answer`, f.answer, 10, 1500);
    });
  };

  const places = new Set<string>();
  const regions = new Set<string>();
  const walk = (n: DestinationSeed, depth: number) => {
    const where = `destination ${n.slug}`;
    editorial(where, n);
    len(`${where} name`, n.name, 2, 120);
    len(`${where} displayName`, n.displayName, 1, 160);
    const expected = ["country", "region", "place"][depth];
    check(n.kind === expected, `${where}: expected kind ${expected}`);
    if (n.kind === "place") {
      check(!places.has(n.slug), `${where}: duplicate place slug`);
      places.add(n.slug);
    }
    if (n.kind === "region") regions.add(n.slug);
    n.children?.forEach((c) => walk(c, depth + 1));
  };
  walk(seed.destinations, 0);

  check(seed.authors.some((a) => a.slug === seed.defaultAuthor), "defaultAuthor is not in authors");
  for (const a of seed.authors) {
    check(SLUG.test(a.slug), `author ${a.slug}: invalid slug`);
    len(`author ${a.slug} name`, a.name, 2, 100);
    len(`author ${a.slug} location`, a.location, 1, 120);
    if (a.bio) check(richDocSchema.safeParse(a.bio).success, `author ${a.slug}: invalid bio`);
  }

  const attractions = new Set<string>();
  const activities = new Set<string>();
  for (const p of seed.pois) {
    const where = `${p.kind} ${p.place}/${p.slug}`;
    editorial(where, p);
    len(`${where} name`, p.name, 2, 120);
    len(`${where} displayName`, p.displayName, 1, 160);
    len(`${where} area`, p.area, 1, 80);
    check(places.has(p.place), `${where}: unknown place`);
    const set = p.kind === "attraction" ? attractions : activities;
    const key = p.kind === "attraction" ? p.slug : `${p.place}/${p.slug}`;
    check(!set.has(key), `${where}: duplicate`);
    set.add(key);
  }

  const transfers = new Set<string>();
  for (const t of seed.transfers) {
    check(places.has(t.from) && places.has(t.to) && t.from !== t.to, `transfer ${t.from}>${t.to}: bad ends`);
    len(`transfer ${t.from}>${t.to} notes`, t.notes, 1, 1000);
    transfers.add(`${t.from}>${t.to}`);
    transfers.add(`${t.from}>${t.to}:${t.mode}`);
  }

  const guideSlugs = new Set<string>();
  for (const g of seed.guides) {
    const where = `guide ${g.slug}`;
    editorial(where, g);
    len(`${where} title`, g.title, 5, 160);
    check(/^[a-z0-9-]{2,40}$/.test(g.category), `${where}: invalid category`);
    for (const d of [g.primaryDestination, ...(g.destinations ?? [])]) {
      if (d) check(places.has(d) || regions.has(d), `${where}: unknown destination ${d}`);
    }
    check(!guideSlugs.has(g.slug), `${where}: duplicate`);
    guideSlugs.add(g.slug);
  }

  for (const it of seed.itineraries) {
    const where = `itinerary ${it.slug}`;
    editorial(where, it);
    len(`${where} title`, it.title, 5, 160);
    check(regions.has(it.region), `${where}: unknown region`);
    check(it.days >= 1 && it.days <= 21, `${where}: days out of range`);
    for (const item of it.items) {
      const at = `${where} day ${item.day} ${item.slot}`;
      check(item.day >= 1 && item.day <= it.days, `${at}: day outside the trip`);
      check(Boolean(item.poi || item.transfer || item.title), `${at}: empty item`);
      if (item.poi) check(attractions.has(item.poi) || activities.has(item.poi), `${at}: unknown poi ${item.poi}`);
      if (item.transfer) check(transfers.has(item.transfer), `${at}: unknown transfer ${item.transfer}`);
      len(`${at} title`, item.title, 1, 120);
      len(`${at} notes`, item.notes, 1, 1000);
    }
  }

  if (problems.length) throw new Error(`Invalid content seed:\n- ${problems.join("\n- ")}`);
}
