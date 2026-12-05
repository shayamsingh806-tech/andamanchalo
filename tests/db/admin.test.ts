/**
 * Phase 6: admin panel database pieces (spec §11). Lead status history,
 * search insights, the stale content report and the team screen, each
 * checked for who may use it.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { insightsSchema } from "@/lib/admin/insights";
import { asAnon, asUser, createTestDb, row, type Db, type Tx } from "./harness";
import { buildWorld, type World } from "./world";

let db: Db;
let w: World;

const FORBIDDEN = { code: "PT403" };
const PERMISSION_DENIED = { code: "42501" };

const count = async (tx: Db | Tx, sql: string, params: unknown[] = []) =>
  (await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params)).rows[0]!.n;

beforeAll(async () => {
  db = await createTestDb();
  w = await buildWorld(db);
});

describe("lead status history", () => {
  it("logs every status change with the admin who made it", async () => {
    await asUser(db, w.users.admin, (tx) =>
      tx.query(`update public.leads set status = 'contacted' where id = $1`, [w.leads.alice]),
    );
    const log = await row<{ actor_id: string; from_status: string; to_status: string; kind: string }>(
      db,
      `select actor_id, from_status, to_status, kind from public.lead_activities
       where lead_id = $1 order by created_at desc limit 1`,
      [w.leads.alice],
    );
    expect(log).toEqual({ actor_id: w.users.admin, from_status: "new", to_status: "contacted", kind: "status_change" });
  });

  it("does not log edits that leave the status alone", async () => {
    const before = await count(db, `select 1 from public.lead_activities where lead_id = $1`, [w.leads.alice]);
    await asUser(db, w.users.admin, (tx) =>
      tx.query(`update public.leads set assigned_to = $2 where id = $1`, [w.leads.alice, w.users.admin]),
    );
    expect(await count(db, `select 1 from public.lead_activities where lead_id = $1`, [w.leads.alice])).toBe(before);
  });

  it("still keeps leads away from editors", async () => {
    const changed = await asUser(db, w.users.editor, (tx) =>
      tx.query(`update public.leads set status = 'lost' where id = $1`, [w.leads.alice]),
    );
    expect(changed.affectedRows).toBe(0);
  });
});

describe("admin_search_insights", () => {
  beforeAll(async () => {
    await db.query(
      `insert into public.search_logs (normalized_query, result_count, ai_status, latency_ms, session_hash, created_at)
       values ('havelock beaches', 4, 'ok', 900, 's1', now() - interval '1 day'),
              ('havelock beaches', 6, 'cached', 100, 's2', now()),
              ('scuba price', 0, 'ok', 700, 's1', now()),
              ('scuba price', 0, 'ok', 650, 's3', now()),
              ('old query', 0, 'ok', 500, 's9', now() - interval '90 days')`,
    );
  });

  it("gives editors top and zero-result queries for the period", async () => {
    const result = await asUser(db, w.users.editor, (tx) =>
      row<{ r: unknown }>(tx, `select public.admin_search_insights(30, 10) as r`),
    );
    // The page reads it through the same schema.
    const r = insightsSchema.parse(result.r);
    expect(r.totals.searches).toBe(4);
    expect(r.totals.sessions).toBe(3);
    expect(r.totals.zero_results).toBe(2);
    expect(r.ai).toEqual({ ok: 3, cached: 1 });
    expect(r.top.map((t) => t.query).sort()).toEqual(["havelock beaches", "scuba price"]);
    expect(r.zero).toHaveLength(1);
    expect(r.zero[0]).toMatchObject({ query: "scuba price", searches: 2, sessions: 2 });
    expect(r.daily.length).toBeGreaterThanOrEqual(1);
  });

  it("includes older searches when the period is longer", async () => {
    const r = await asUser(db, w.users.editor, (tx) =>
      row<{ r: { zero: { query: string }[] } }>(tx, `select public.admin_search_insights(365) as r`),
    );
    expect(r.r.zero.map((z) => z.query)).toContain("old query");
  });

  it("refuses moderators, travellers and visitors", async () => {
    await expect(
      asUser(db, w.users.moderator, (tx) => tx.query(`select public.admin_search_insights()`)),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(
      asUser(db, w.users.alice, (tx) => tx.query(`select public.admin_search_insights()`)),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(asAnon(db, (tx) => tx.query(`select public.admin_search_insights()`))).rejects.toMatchObject(
      PERMISSION_DENIED,
    );
  });
});

describe("admin_stale_content", () => {
  let freshBlock: string;
  let oldBlock: string;
  let unverifiedFaq: string;
  let mapBlock: string;

  beforeAll(async () => {
    const block = async (type: string, verifiedAt: string | null, needs: boolean) =>
      (
        await row<{ id: string }>(
          db,
          `insert into public.content_blocks (destination_id, block_type, heading, data, verified_at, needs_verification)
           values ($1, $2::public.block_type, $3, '{}'::jsonb, $4::timestamptz, $5) returning id`,
          [w.destinations.place, type, `${type} heading`, verifiedAt, needs],
        )
      ).id;
    freshBlock = await block("best_time", new Date().toISOString(), false);
    oldBlock = await block("how_to_reach", new Date(Date.now() - 300 * 86_400_000).toISOString(), false);
    mapBlock = await block("map", null, true);
    unverifiedFaq = (
      await row<{ id: string }>(
        db,
        `insert into public.faqs (poi_id, question, answer) values ($1, 'Is it safe to swim?', 'Check the flags at the beach first.')
         returning id`,
        [w.pois.published],
      )
    ).id;
  });

  it("lists facts verified more than six months ago or never", async () => {
    const rows = await asUser(db, w.users.editor, (tx) =>
      tx.query<{ item_type: string; item_id: string; owner_name: string; owner_type: string }>(
        `select item_type, item_id, owner_name, owner_type from public.admin_stale_content(6)`,
      ),
    );
    const ids = rows.rows.map((r) => r.item_id);
    expect(ids).toContain(oldBlock);
    expect(ids).toContain(unverifiedFaq);
    expect(ids).not.toContain(freshBlock);
    expect(ids).not.toContain(mapBlock);
    expect(rows.rows.find((r) => r.item_id === unverifiedFaq)).toMatchObject({
      item_type: "faq",
      owner_type: "poi",
      owner_name: "Radhanagar Beach",
    });
  });

  it("uses the period it is given", async () => {
    const rows = await asUser(db, w.users.editor, (tx) =>
      tx.query<{ item_id: string }>(`select item_id from public.admin_stale_content(12)`),
    );
    expect(rows.rows.map((r) => r.item_id)).not.toContain(oldBlock);
  });

  it("refuses moderators and visitors", async () => {
    await expect(
      asUser(db, w.users.moderator, (tx) => tx.query(`select * from public.admin_stale_content()`)),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(asAnon(db, (tx) => tx.query(`select * from public.admin_stale_content()`))).rejects.toMatchObject(
      PERMISSION_DENIED,
    );
  });
});

describe("team screen", () => {
  it("lists staff with their roles for admins", async () => {
    const staff = await asUser(db, w.users.admin, (tx) =>
      tx.query<{ email: string; roles: string[] }>(`select email, roles from public.admin_list_staff()`),
    );
    const byEmail = Object.fromEntries(staff.rows.map((s) => [s.email, s.roles]));
    expect(byEmail["admin@test.local"]).toContain("admin");
    expect(byEmail["editor@test.local"]).toContain("editor");
    expect(byEmail["mod@test.local"]).toContain("moderator");
    expect(byEmail["alice@test.local"]).toBeUndefined();
  });

  it("finds one account by exact email, ignoring case", async () => {
    const found = await asUser(db, w.users.admin, (tx) =>
      tx.query<{ user_id: string }>(`select user_id from public.admin_find_user($1)`, ["  ALICE@test.local "]),
    );
    expect(found.rows).toEqual([{ user_id: w.users.alice }]);
    const none = await asUser(db, w.users.admin, (tx) =>
      tx.query(`select * from public.admin_find_user($1)`, ["alice@"]),
    );
    expect(none.rows).toHaveLength(0);
  });

  it("is for admins only", async () => {
    await expect(
      asUser(db, w.users.editor, (tx) => tx.query(`select * from public.admin_list_staff()`)),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(
      asUser(db, w.users.editor, (tx) => tx.query(`select * from public.admin_find_user('alice@test.local')`)),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(asAnon(db, (tx) => tx.query(`select * from public.admin_list_staff()`))).rejects.toMatchObject(
      PERMISSION_DENIED,
    );
  });
});

describe("settings, redirects and lead notes", () => {
  it("lets admins change settings, which anon reads only when public", async () => {
    await asUser(db, w.users.admin, (tx) =>
      tx.query(
        `insert into public.site_settings (key, value, is_public) values ('whatsapp', '{"number": "+91 90000 00000"}', true)
         on conflict (key) do update set value = excluded.value`,
      ),
    );
    await db.query(
      `insert into public.site_settings (key, value, is_public) values ('search_limits', '{"guest_per_hour": 20, "user_per_hour": 60}', false)
       on conflict (key) do nothing`,
    );
    const seen = await asAnon(db, (tx) => tx.query<{ key: string }>(`select key from public.site_settings where key in ('whatsapp', 'search_limits')`));
    expect(seen.rows.map((r) => r.key)).toEqual(["whatsapp"]);
    const editorWrite = await asUser(db, w.users.editor, (tx) =>
      tx.query(`update public.site_settings set value = '{"number": null}' where key = 'whatsapp'`),
    );
    expect(editorWrite.affectedRows).toBe(0);
  });

  it("lets editors manage redirects but not moderators or travellers", async () => {
    await asUser(db, w.users.editor, (tx) =>
      tx.query(`insert into public.redirects (from_path, to_path, status_code) values ('/old-blog/neil', '/guides/neil', 301)`),
    );
    await expect(
      asUser(db, w.users.moderator, (tx) => tx.query(`insert into public.redirects (from_path, to_path) values ('/x', '/y')`)),
    ).rejects.toMatchObject({ code: "42501" });
    const removed = await asUser(db, w.users.alice, (tx) => tx.query(`delete from public.redirects where from_path = '/old-blog/neil'`));
    expect(removed.affectedRows).toBe(0);
    // The public site resolves it.
    const hit = await asAnon(db, (tx) => tx.query<{ to_path: string }>(`select to_path from public.resolve_redirect('/old-blog/neil')`));
    expect(hit.rows[0]?.to_path).toBe("/guides/neil");
  });

  it("keeps lead notes to admins", async () => {
    await asUser(db, w.users.admin, (tx) =>
      tx.query(`insert into public.lead_activities (lead_id, actor_id, kind, note) values ($1, $2, 'call', 'Called, will send quote')`, [
        w.leads.alice,
        w.users.admin,
      ]),
    );
    await expect(
      asUser(db, w.users.editor, (tx) =>
        tx.query(`insert into public.lead_activities (lead_id, kind, note) values ($1, 'note', 'x')`, [w.leads.alice]),
      ),
    ).rejects.toMatchObject({ code: "42501" });
    const visible = await asUser(db, w.users.editor, (tx) => count(tx, `select 1 from public.lead_activities where lead_id = $1`, [w.leads.alice]));
    expect(visible).toBe(0);
  });
});

describe("editor stamps", () => {
  it("records who edited a page and can't be spoofed", async () => {
    await asUser(db, w.users.editor, (tx) =>
      tx.query(`update public.destinations set summary = 'Edited', created_by = $2, updated_by = $2 where id = $1`, [
        w.destinations.place,
        w.users.alice,
      ]),
    );
    const r = await row<{ created_by: string | null; updated_by: string }>(
      db,
      `select created_by, updated_by from public.destinations where id = $1`,
      [w.destinations.place],
    );
    expect(r.updated_by).toBe(w.users.editor);
    expect(r.created_by).not.toBe(w.users.alice);
  });
});
