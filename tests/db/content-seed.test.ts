/**
 * The typed Andaman seed (content/seed): loads completely, links resolve,
 * stays idempotent, never invents facts in structured columns, and the
 * --publish option makes it visible to anon through RLS.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { defaultSeed } from "../../content/seed";
import { parseBlocks, type BlockRow } from "../../lib/content/blocks";
import { asAnon, createTestDb, row, seed, type Db } from "./harness";

let db: Db;

beforeAll(async () => {
  db = await createTestDb({ seed: true });
});

const count = async (query: string) => (await row<{ n: number }>(db, `select count(*)::int as n from (${query}) q`)).n;

describe("content seed", () => {
  it("loads every entity of the seed as a draft", async () => {
    const pois = defaultSeed.pois;
    expect(await count(`select 1 from public.authors`)).toBe(defaultSeed.authors.length);
    expect(await count(`select 1 from public.pois where kind = 'attraction'`)).toBe(
      pois.filter((p) => p.kind === "attraction").length,
    );
    expect(await count(`select 1 from public.pois where kind = 'activity'`)).toBe(
      pois.filter((p) => p.kind === "activity").length,
    );
    expect(await count(`select 1 from public.transfer_routes`)).toBe(defaultSeed.transfers.length);
    expect(await count(`select 1 from public.guides`)).toBe(defaultSeed.guides.length);
    expect(await count(`select 1 from public.itinerary_templates`)).toBe(defaultSeed.itineraries.length);
    for (const table of ["destinations", "pois", "transfer_routes", "guides", "itinerary_templates"]) {
      expect(await count(`select 1 from public.${table} where status <> 'draft'`), table).toBe(0);
    }
  });

  it("gives every place page 8-12 FAQs and the spec's fact blocks", async () => {
    const { rows } = await db.query<{ slug: string; faqs: number; blocks: string[] }>(`
      select d.slug,
             (select count(*)::int from public.faqs f where f.destination_id = d.id) as faqs,
             (select array_agg(block_type::text order by position) from public.content_blocks b where b.destination_id = d.id) as blocks
      from public.destinations d where d.kind = 'place'`);
    expect(rows).toHaveLength(5);
    for (const r of rows) {
      expect(r.faqs, r.slug).toBeGreaterThanOrEqual(8);
      expect(r.faqs, r.slug).toBeLessThanOrEqual(12);
      expect(r.blocks, r.slug).toEqual(expect.arrayContaining(["key_facts", "best_time", "how_to_reach"]));
    }
  });

  it("stores only block data that the renderers accept", async () => {
    const { rows } = await db.query<BlockRow>(`select * from public.content_blocks`);
    expect(rows.length).toBeGreaterThan(50);
    expect(parseBlocks(rows)).toHaveLength(rows.length);
  });

  it("resolves every itinerary item and tag", async () => {
    const items = defaultSeed.itineraries.flatMap((i) => i.items);
    expect(await count(`select 1 from public.itinerary_template_items`)).toBe(items.length);
    expect(await count(`select 1 from public.itinerary_template_items where poi_id is not null`)).toBe(
      items.filter((i) => i.poi).length,
    );
    expect(await count(`select 1 from public.itinerary_template_items where transfer_route_id is not null`)).toBe(
      items.filter((i) => i.transfer).length,
    );

    const tagged = [
      ...defaultSeed.pois,
      ...defaultSeed.guides,
      ...defaultSeed.itineraries,
    ].reduce((n, e) => n + (e.tags?.length ?? 0), 0);
    const destTags = (function walk(n: typeof defaultSeed.destinations): number {
      return (n.tags?.length ?? 0) + (n.children ?? []).reduce((s, c) => s + walk(c), 0);
    })(defaultSeed.destinations);
    const linked = await count(`
      select 1 from public.destination_tags union all select 1 from public.poi_tags
      union all select 1 from public.guide_tags union all select 1 from public.itinerary_template_tags`);
    expect(linked).toBe(tagged + destTags);
  });

  it("never fills structured fact columns (prices, times, coordinates) from the seed", async () => {
    expect(
      await count(`select 1 from public.pois where lat is not null or price_min_inr is not null
                   or duration_min_minutes is not null or opening_hours is not null`),
    ).toBe(0);
    expect(
      await count(`select 1 from public.transfer_routes where duration_min_minutes is not null
                   or price_min_inr is not null or departures is not null or not needs_verification`),
    ).toBe(0);
    expect(await count(`select 1 from public.content_blocks where verified_at is not null or not needs_verification`)).toBe(0);
  });

  it("is idempotent and keeps editors' changes", async () => {
    await db.query(`update public.faqs set answer = 'Edited by an editor, keep me.' where position = 0
                    and destination_id = (select id from public.destinations where slug = 'neil-island')`);
    const blocksBefore = await count(`select 1 from public.content_blocks`);
    const report = await seed(db);
    for (const entity of ["authors", "destinations", "pois", "transfers", "guides", "itineraries"] as const) {
      expect(report[entity].inserted, entity).toBe(0);
    }
    expect(await count(`select 1 from public.content_blocks`)).toBe(blocksBefore);
    expect(await count(`select 1 from public.faqs where answer = 'Edited by an editor, keep me.'`)).toBe(1);
  });
});

describe("content seed with --publish", () => {
  let published: Db;

  beforeAll(async () => {
    published = await createTestDb({ seed: true, publish: true });
  });

  it("publishes the seed so anon can read pages, blocks and FAQs", async () => {
    await asAnon(published, async (tx) => {
      const places = await tx.query(`select 1 from public.destinations where kind = 'place'`);
      expect(places.rows).toHaveLength(5);
      const pois = await tx.query(`select 1 from public.pois`);
      expect(pois.rows).toHaveLength(defaultSeed.pois.length);
      const blocks = await tx.query(`select 1 from public.content_blocks`);
      expect(blocks.rows.length).toBeGreaterThan(50);
      const faqs = await tx.query(`select 1 from public.faqs`);
      expect(faqs.rows.length).toBeGreaterThan(50);
      const items = await tx.query(`select 1 from public.itinerary_template_items`);
      expect(items.rows.length).toBeGreaterThan(0);
    });
  });

  it("does not republish rows an editor archived", async () => {
    await published.query(`update public.guides set status = 'archived' where slug = 'andaman-permits'`);
    await seed(published, { publish: true });
    const g = await row<{ status: string }>(published, `select status from public.guides where slug = 'andaman-permits'`);
    expect(g.status).toBe("archived");
  });
});
