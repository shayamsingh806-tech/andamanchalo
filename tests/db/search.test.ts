/**
 * Phase 3 search SQL: candidate retrieval and filters, autocomplete, popular
 * searches, the embedding worker's RPCs, re-indexing triggers on child rows,
 * and who may call what.
 */
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashEmbedding } from "../../lib/embeddings/mock";
import { asAnon, asService, asUser, createTestDb, row, type Db } from "./harness";
import { buildWorld, type World } from "./world";

const DIMS = 1024;
const vec = (text: string) => JSON.stringify(hashEmbedding(text, DIMS));

/** PGlite sends an empty JS array as "", so arrays go in as Postgres literals. */
const pgArray = (values: ReadonlyArray<string | number>) => `{${values.map((v) => JSON.stringify(v)).join(",")}}`;

const HAVELOCK = randomUUID();
const NEIL = randomUUID();

interface Doc {
  entity_type?: string;
  title: string;
  body_text?: string;
  summary?: string;
  kind?: string | null;
  category?: string | null;
  place_ids?: string[];
  months?: number[];
  traveller_types?: string[];
  budget_min_inr?: number | null;
  duration_days?: number | null;
  tags?: string[];
}

async function addDoc(db: Db, doc: Doc): Promise<string> {
  const entityId = randomUUID();
  const { id } = await row<{ id: string }>(
    db,
    `insert into public.search_documents
       (entity_type, entity_id, url, title, summary, body_text, kind, category, place_ids, months,
        traveller_types, budget_min_inr, duration_days, tags, content_hash)
     values ($1::public.search_entity, $2, $3, $4, $5, $6, $7, $8, $9::uuid[], $10::smallint[],
             $11::public.traveller_type[], $12, $13, $14::text[], 'h1')
     returning id`,
    [
      doc.entity_type ?? "poi",
      entityId,
      `/x/${entityId}`,
      doc.title,
      doc.summary ?? null,
      doc.body_text ?? "",
      doc.kind ?? null,
      doc.category ?? null,
      pgArray(doc.place_ids ?? []),
      pgArray(doc.months ?? []),
      pgArray(doc.traveller_types ?? []),
      doc.budget_min_inr ?? null,
      doc.duration_days ?? null,
      pgArray(doc.tags ?? []),
    ],
  );
  return id;
}

interface Candidate {
  id: string;
  title: string;
  keyword_rank: number | null;
  fuzzy_rank: number | null;
  vector_rank: number | null;
}

const ARGS = [
  "p_query",
  "p_embedding",
  "p_types",
  "p_place_ids",
  "p_category",
  "p_month",
  "p_budget_max_inr",
  "p_days",
  "p_traveller",
  "p_max_distance",
] as const;
type Args = Partial<Record<(typeof ARGS)[number], unknown>>;

/** search_candidates() as anon (the role the site calls it with). */
async function candidates(db: Db, args: Args): Promise<Candidate[]> {
  const named = ARGS.filter((a) => a in args);
  const casts: Record<string, string> = {
    p_embedding: "::extensions.vector",
    p_types: "::public.search_entity[]",
    p_place_ids: "::uuid[]",
    p_month: "::smallint",
    p_days: "::smallint",
    p_traveller: "::public.traveller_type",
  };
  const sql = `select * from public.search_candidates(${named.map((a, i) => `${a} => $${i + 1}${casts[a] ?? ""}`).join(", ")})`;
  const values = named.map((a) => (Array.isArray(args[a]) ? pgArray(args[a] as string[]) : args[a]));
  const { rows } = await asAnon(db, (tx) => tx.query<Candidate>(sql, values));
  return rows;
}

const titles = (rows: Candidate[]) => rows.map((r) => r.title).sort();

describe("search_candidates and search_suggest", () => {
  let db: Db;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    db = await createTestDb();
    ids.kalapathar = await addDoc(db, {
      title: "Kalapathar Beach",
      body_text: "A quiet beach on the east coast of Havelock, good for sunrise walks.",
      kind: "attraction",
      category: "beach",
      place_ids: [HAVELOCK],
      months: [11, 12, 1],
    });
    ids.radhanagar = await addDoc(db, {
      title: "Radhanagar Beach",
      body_text: "A long west-facing beach on Havelock, busy at sunset.",
      kind: "attraction",
      category: "beach",
      place_ids: [HAVELOCK],
    });
    ids.cellular = await addDoc(db, {
      title: "Cellular Jail",
      body_text: "A colonial prison and national memorial in Port Blair with a light and sound show.",
      kind: "attraction",
      category: "museum",
    });
    ids.scuba = await addDoc(db, {
      title: "Scuba Diving at Neil",
      body_text: "Shore dives over coral reefs for beginners.",
      kind: "activity",
      category: "dive",
      place_ids: [NEIL],
      budget_min_inr: 5000,
    });
    ids.havelock = await addDoc(db, {
      entity_type: "destination",
      title: "Havelock Island",
      body_text: "Beaches, diving and forest walks.",
      kind: "place",
      place_ids: [HAVELOCK],
      tags: ["Swaraj Dweep"],
    });
    ids.guide = await addDoc(db, {
      entity_type: "guide",
      title: "Best Time to Visit the Andamans",
      body_text: "Beach weather is best from November to April.",
      kind: "planning",
      category: "planning",
      place_ids: [HAVELOCK, NEIL],
    });
    ids.family = await addDoc(db, {
      entity_type: "itinerary_template",
      title: "Five Days for Families",
      body_text: "Day 1: Port Blair. Day 2: Havelock beaches.",
      place_ids: [HAVELOCK],
      traveller_types: ["family"],
      duration_days: 5,
    });
    ids.week = await addDoc(db, {
      entity_type: "itinerary_template",
      title: "A Week for Couples",
      body_text: "Day 1: Port Blair. Day 3: Havelock beaches at sunset.",
      place_ids: [HAVELOCK, NEIL],
      traveller_types: ["couple"],
      duration_days: 7,
    });
  });

  it("finds pages that match only some words of a long question, best match first", async () => {
    const rows = await candidates(db, { p_query: "quiet beaches near havelock for sunrise" });
    const kw = rows.filter((r) => r.keyword_rank !== null).sort((a, b) => a.keyword_rank! - b.keyword_rank!);
    expect(kw[0]!.title).toBe("Kalapathar Beach");
    expect(kw.map((r) => r.title)).toContain("Radhanagar Beach");
    expect(kw.map((r) => r.title)).not.toContain("Cellular Jail");
    expect(rows.every((r) => r.vector_rank === null)).toBe(true); // no embedding: keyword-only
  });

  it("finds no keyword matches for stop words, and nothing for an empty query", async () => {
    const rows = await candidates(db, { p_query: "the and of" });
    expect(rows.every((r) => r.keyword_rank === null)).toBe(true);
    expect(await candidates(db, { p_query: "" })).toEqual([]);
    expect(await candidates(db, { p_query: "   " })).toEqual([]);
    expect(await candidates(db, { p_query: null })).toEqual([]);
  });

  it("matches misspelt short queries on the title", async () => {
    const rows = await candidates(db, { p_query: "havlock" });
    const hit = rows.find((r) => r.title === "Havelock Island");
    expect(hit?.fuzzy_rank).toBe(1);
    expect(hit?.keyword_rank).toBeNull();
  });

  it("applies filters, where an empty value means any", async () => {
    const q = "beach havelock neil port blair diving day";
    expect(titles(await candidates(db, { p_query: q, p_place_ids: [NEIL] }))).toEqual([
      "A Week for Couples",
      "Best Time to Visit the Andamans",
      "Scuba Diving at Neil",
    ]);
    // Category narrows attractions and activities only.
    expect(titles(await candidates(db, { p_query: q, p_category: "dive" }))).toEqual([
      "A Week for Couples",
      "Best Time to Visit the Andamans",
      "Five Days for Families",
      "Havelock Island",
      "Scuba Diving at Neil",
    ]);
    // Month: Kalapathar lists Nov-Jan, the others list no months.
    const june = titles(await candidates(db, { p_query: "beach", p_month: 6 }));
    expect(june).not.toContain("Kalapathar Beach");
    expect(june).toContain("Radhanagar Beach");
    expect(titles(await candidates(db, { p_query: "beach", p_month: 12 }))).toContain("Kalapathar Beach");
    // Budget, days, traveller type and entity types.
    expect(titles(await candidates(db, { p_query: "diving", p_budget_max_inr: 4000 }))).not.toContain(
      "Scuba Diving at Neil",
    );
    expect(titles(await candidates(db, { p_query: "diving", p_budget_max_inr: 6000 }))).toContain("Scuba Diving at Neil");
    const fiveDays = titles(await candidates(db, { p_query: "day port blair", p_days: 5 }));
    expect(fiveDays).toContain("Five Days for Families");
    expect(fiveDays).not.toContain("A Week for Couples");
    expect(fiveDays).toContain("Cellular Jail"); // no length: not excluded
    const couples = titles(await candidates(db, { p_query: "day port blair", p_traveller: "couple" }));
    expect(couples).toContain("A Week for Couples");
    expect(couples).not.toContain("Five Days for Families");
    expect(titles(await candidates(db, { p_query: q, p_types: ["guide"] }))).toEqual([
      "Best Time to Visit the Andamans",
    ]);
  });

  it("adds vector matches when an embedding is passed, capped by distance", async () => {
    await asService(db, (tx) =>
      tx.query(`select public.replace_search_chunks($1, 'h1', 'mock-hash-v1', $2)`, [
        ids.scuba,
        JSON.stringify([{ index: 0, content: "Scuba Diving at Neil", embedding: hashEmbedding("coral reef shore dives", DIMS) }]),
      ]),
    );
    const near = await candidates(db, { p_query: "zzzz", p_embedding: vec("coral reef shore dives") });
    expect(near).toHaveLength(1);
    expect(near[0]).toMatchObject({ title: "Scuba Diving at Neil", vector_rank: 1, keyword_rank: null });
    expect(await candidates(db, { p_query: "zzzz", p_embedding: vec("ferry timetable port blair") })).toEqual([]);
    // Filters apply to vector matches too.
    expect(
      await candidates(db, { p_query: "zzzz", p_embedding: vec("coral reef shore dives"), p_place_ids: [HAVELOCK] }),
    ).toEqual([]);
  });

  it("suggests titles by prefix, word start, alternate name and close spelling", async () => {
    const suggest = async (q: string, limit?: number) =>
      (
        await asAnon(db, (tx) =>
          tx.query<{ title: string }>(`select title from public.search_suggest($1, $2)`, [q, limit ?? 8]),
        )
      ).rows.map((r) => r.title);

    expect((await suggest("kala"))[0]).toBe("Kalapathar Beach");
    expect(await suggest("beach")).toEqual(expect.arrayContaining(["Kalapathar Beach", "Radhanagar Beach"]));
    expect(await suggest("swaraj")).toEqual(["Havelock Island"]);
    expect(await suggest("havlock")).toContain("Havelock Island");
    expect(await suggest("h")).toEqual([]); // too short
    expect(await suggest("%%")).toEqual([]); // LIKE wildcards are literal
    expect(await suggest("__")).toEqual([]);
    expect((await suggest("be", 100)).length).toBeLessThanOrEqual(10);
  });
});

describe("popular_searches", () => {
  let db: Db;

  beforeAll(async () => {
    db = await createTestDb();
    const log = (query: string, session: string, results = 3, daysAgo = 0) =>
      db.query(
        `insert into public.search_logs (normalized_query, result_count, ai_status, session_hash, created_at)
         values ($1, $2, 'ok', $3, now() - make_interval(days => $4))`,
        [query, results, session, daysAgo],
      );
    for (const s of ["a", "b", "c", "d"]) await log("scuba diving", s);
    for (const s of ["a", "b", "c"]) await log("best beaches", s);
    for (const s of ["a", "b"]) await log("rare query", s); // too few visitors
    for (const s of ["a", "b", "c"]) await log("zzz nothing", s, 0); // found nothing
    for (const s of ["a", "b", "c"]) await log("mail [email] trip", s); // scrubbed
    for (const s of ["a", "b", "c"]) await log("old query", s, 3, 45); // outside the window
    await log("scuba diving", "a"); // same visitor again: counts as a search, not a visitor
  });

  it("lists queries that found results, typed by at least 3 visitors, most searched first", async () => {
    const { rows } = await asService(db, (tx) =>
      tx.query<{ query: string; searches: number }>(`select query, searches::int from public.popular_searches(30, 8, 1)`),
    );
    expect(rows).toEqual([
      { query: "scuba diving", searches: 5 },
      { query: "best beaches", searches: 3 },
    ]);
  });

  it("is not callable from the browser", async () => {
    await expect(asAnon(db, (tx) => tx.query(`select * from public.popular_searches()`))).rejects.toMatchObject({
      code: "42501",
    });
  });
});

describe("embedding worker RPCs", () => {
  let db: Db;
  let w: World;

  beforeEach(async () => {
    db = await createTestDb();
    w = await buildWorld(db);
    await db.query(`delete from public.embedding_jobs`);
  });

  const job = async (entityId: string) =>
    row<{ id: number; status: string; attempts: number; run_after: string; last_error: string | null }>(
      db,
      `select id, status, attempts, run_after, last_error from public.embedding_jobs
        where entity_id = $1 order by id desc limit 1`,
      [entityId],
    );
  const claim = () => asService(db, (tx) => tx.query(`select * from public.claim_embedding_jobs(10)`));
  const finish = (id: number, error: string | null) =>
    asService(db, (tx) => tx.query(`select public.finish_embedding_job($1, $2)`, [id, error]));

  it("retries a failed job with backoff and gives up after 5 attempts", async () => {
    await db.query(`update public.pois set name = 'Radhanagar Beach (edited)' where id = $1`, [w.pois.published]);
    let current = await job(w.pois.published);

    await claim();
    await finish(current.id, "provider timeout");
    current = await job(w.pois.published);
    expect(current).toMatchObject({ status: "pending", attempts: 1, last_error: "provider timeout" });
    const delay = (await row<{ s: number }>(db, `select extract(epoch from run_after - now())::int as s from public.embedding_jobs where id = $1`, [current.id])).s;
    expect(delay).toBeGreaterThan(100);
    expect(delay).toBeLessThanOrEqual(120);

    for (let attempt = 2; attempt <= 5; attempt++) {
      await db.query(`update public.embedding_jobs set run_after = now() where id = $1`, [current.id]);
      await claim();
      await finish(current.id, `failure ${attempt}`);
    }
    expect(await job(w.pois.published)).toMatchObject({ status: "failed", attempts: 5, last_error: "failure 5" });
  });

  it("closes a failed job when a newer one for the page is already queued", async () => {
    await db.query(`update public.pois set name = 'Edit one' where id = $1`, [w.pois.published]);
    const first = await job(w.pois.published);
    await claim();
    await db.query(`update public.pois set name = 'Edit two' where id = $1`, [w.pois.published]); // queued while processing
    await finish(first.id, "provider error");
    const { rows } = await db.query<{ id: number; status: string }>(
      `select id, status from public.embedding_jobs where entity_id = $1 order by id`,
      [w.pois.published],
    );
    expect(rows.map((r) => r.status)).toEqual(["done", "pending"]);
  });

  it("marks a successful job done and ignores jobs that are not processing", async () => {
    await db.query(`update public.pois set name = 'Edit' where id = $1`, [w.pois.published]);
    const pending = await job(w.pois.published);
    await finish(pending.id, null); // not claimed: no change
    expect((await job(w.pois.published)).status).toBe("pending");
    await claim();
    await finish(pending.id, null);
    expect(await job(w.pois.published)).toMatchObject({ status: "done", last_error: null });
  });

  it("reclaims a job stuck in processing for 15 minutes", async () => {
    await db.query(`update public.pois set name = 'Edit' where id = $1`, [w.pois.published]);
    const stuck = await job(w.pois.published);
    expect((await claim()).rows).toHaveLength(1);
    expect((await claim()).rows).toHaveLength(0);
    await db.query(`alter table public.embedding_jobs disable trigger user`);
    await db.query(`update public.embedding_jobs set updated_at = now() - interval '16 minutes' where id = $1`, [stuck.id]);
    await db.query(`alter table public.embedding_jobs enable trigger user`);
    const again = await claim();
    expect(again.rows).toHaveLength(1);
    expect((again.rows[0] as { attempts: number }).attempts).toBe(2);
  });

  it("swaps chunks only for the text the worker read, and tracks which pages need embeddings", async () => {
    const doc = await addDoc(db, { title: "Neil Island", body_text: "Small and quiet." });
    const missing = async (model: string) =>
      (
        await asService(db, (tx) =>
          tx.query<{ id: string }>(`select id from public.documents_missing_embeddings($1, 100)`, [model]),
        )
      ).rows.map((r) => r.id);
    const replace = (hash: string, chunks: number) =>
      asService(db, (tx) =>
        row<{ n: number }>(tx, `select public.replace_search_chunks($1, $2, 'm1', $3) as n`, [
          doc,
          hash,
          JSON.stringify(
            Array.from({ length: chunks }, (_, i) => ({ index: i, content: `c${i}`, embedding: hashEmbedding(`c${i}`, DIMS) })),
          ),
        ]),
      );

    expect(await missing("m1")).toContain(doc);
    expect((await replace("stale-hash", 2)).n).toBe(0);
    expect(await missing("m1")).toContain(doc);
    expect((await replace("h1", 3)).n).toBe(3);
    expect((await replace("h1", 2)).n).toBe(2);
    const { n } = await row<{ n: number }>(db, `select count(*)::int as n from public.search_chunks where document_id = $1`, [doc]);
    expect(n).toBe(2);
    expect(await missing("m1")).not.toContain(doc);
    expect(await missing("m2")).toContain(doc); // a model change re-embeds everything
  });

  it("are callable only by the service role", async () => {
    for (const sql of [
      `select public.finish_embedding_job(1, null)`,
      `select * from public.documents_missing_embeddings('m1')`,
      `select public.replace_search_chunks(gen_random_uuid(), 'h', 'm', '[]')`,
    ]) {
      await expect(asUser(db, w.users.admin, (tx) => tx.query(sql)), sql).rejects.toMatchObject({ code: "42501" });
      await expect(asAnon(db, (tx) => tx.query(sql)), sql).rejects.toMatchObject({ code: "42501" });
    }
  });
});

describe("re-indexing on child rows", () => {
  let db: Db;
  let w: World;

  beforeEach(async () => {
    db = await createTestDb();
    w = await buildWorld(db);
    await db.query(`delete from public.embedding_jobs`);
  });

  const queued = async () =>
    (
      await db.query<{ entity_type: string; entity_id: string; action: string }>(
        `select entity_type, entity_id, action from public.embedding_jobs where status = 'pending' order by id`,
      )
    ).rows;

  it("re-indexes a published page when its FAQs or tags change", async () => {
    await db.query(
      `insert into public.faqs (poi_id, question, answer) values ($1, 'Is it crowded?', 'Busier at sunset than at sunrise.')`,
      [w.pois.published],
    );
    expect(await queued()).toEqual([{ entity_type: "poi", entity_id: w.pois.published, action: "upsert" }]);

    await db.query(`delete from public.embedding_jobs`);
    const tag = await row<{ id: string }>(db, `insert into public.tags (slug, name, kind) values ('quiet', 'Quiet', 'feature') returning id`);
    await db.query(`insert into public.destination_tags (destination_id, tag_id) values ($1, $2)`, [w.destinations.place, tag.id]);
    expect(await queued()).toEqual([{ entity_type: "destination", entity_id: w.destinations.place, action: "upsert" }]);

    await db.query(`delete from public.embedding_jobs`);
    await db.query(`delete from public.tags where id = $1`, [tag.id]); // cascades to destination_tags
    expect(await queued()).toEqual([{ entity_type: "destination", entity_id: w.destinations.place, action: "upsert" }]);
  });

  it("ignores changes to drafts", async () => {
    await db.query(
      `insert into public.faqs (poi_id, question, answer) values ($1, 'Is it crowded?', 'Busier at sunset than at sunrise.')`,
      [w.pois.draft],
    );
    expect(await queued()).toEqual([]);
  });
});
