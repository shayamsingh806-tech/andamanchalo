/**
 * Phase 7: the privacy retention job (public.run_privacy_maintenance) does
 * what the privacy policy says, only the service role may run it, and
 * purging hashes doesn't count as an edit.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { asAnon, asService, asUser, createTestDb, row, type Db } from "./harness";
import { buildWorld, type World } from "./world";

let db: Db;
let w: World;

const run = () => asService(db, async (tx) => (await tx.query<{ r: Record<string, unknown> }>(`select public.run_privacy_maintenance() as r`)).rows[0]!.r);

beforeAll(async () => {
  db = await createTestDb();
  w = await buildWorld(db);
});

describe("run_privacy_maintenance", () => {
  it("can only be run by the service role", async () => {
    await expect(asAnon(db, (tx) => tx.query(`select public.run_privacy_maintenance()`))).rejects.toMatchObject({ code: "42501" });
    await expect(asUser(db, w.users.admin, (tx) => tx.query(`select public.run_privacy_maintenance()`))).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("clears IP and browser hashes after 90 days without touching updated_at", async () => {
    // Bob's review is 100 days old; Alice's is new.
    await db.query(
      `update public.reviews set created_at = now() - interval '100 days', ua_hash = 'uahash' where id = $1`,
      [w.reviews.bobApproved],
    );
    const before = await row<{ updated_at: string }>(db, `select updated_at::text from public.reviews where id = $1`, [w.reviews.bobApproved]);

    const report = await run();
    expect(report.review_hashes).toBe(1);

    const old = await row<{ ip_hash: string | null; ua_hash: string | null; updated_at: string }>(
      db,
      `select ip_hash, ua_hash, updated_at::text from public.reviews where id = $1`,
      [w.reviews.bobApproved],
    );
    expect(old).toEqual({ ip_hash: null, ua_hash: null, updated_at: before.updated_at });
    const recent = await row<{ ip_hash: string | null }>(db, `select ip_hash from public.reviews where id = $1`, [w.reviews.alicePending]);
    expect(recent.ip_hash).toBe("iphash");
  });

  it("still bumps updated_at for real edits", async () => {
    const before = await row<{ updated_at: string }>(db, `select updated_at::text from public.reviews where id = $1`, [w.reviews.bobApproved]);
    await db.query(`update public.reviews set title = 'Calm and lovely' where id = $1`, [w.reviews.bobApproved]);
    const after = await row<{ updated_at: string }>(db, `select updated_at::text from public.reviews where id = $1`, [w.reviews.bobApproved]);
    expect(after.updated_at).not.toBe(before.updated_at);
  });

  it("deletes day-old rate limits and 13-month-old search records", async () => {
    await db.query(
      `insert into public.rate_limits (key, window_start, count) values
         ('old', now() - interval '2 days', 1), ('new', now() - interval '1 hour', 1)`,
    );
    await db.query(
      `insert into public.search_logs (created_at, normalized_query, result_count, ai_status) values
         (now() - interval '14 months', 'old query', 1, 'ok'), (now() - interval '1 month', 'new query', 1, 'ok')`,
    );
    const report = await run();
    expect(report.rate_limits_deleted).toBe(1);
    expect(report.search_logs_deleted).toBe(1);
    const keys = await db.query<{ key: string }>(`select key from public.rate_limits where key in ('old', 'new')`);
    expect(keys.rows.map((r) => r.key)).toEqual(["new"]);
    const queries = await db.query<{ q: string }>(`select normalized_query as q from public.search_logs where normalized_query like '% query'`);
    expect(queries.rows.map((r) => r.q)).toEqual(["new query"]);
  });

  it("keeps enquiries until a retention period is set, then anonymises old ones", async () => {
    await db.query(`update public.leads set created_at = now() - interval '7 months', phone = '+91 90000 00000', message = 'Hi' where id = $1`, [
      w.leads.alice,
    ]);
    const recent = (
      await row<{ id: string }>(
        db,
        `insert into public.leads (name, email, source, consent_version) values ('Recent', 'recent@test.local', 'contact_form', 'v1') returning id`,
      )
    ).id;

    expect((await run()).leads_anonymised).toBe(0);

    await db.query(
      `insert into public.site_settings (key, value) values ('privacy', '{"lead_retention_months": 6}')
       on conflict (key) do update set value = excluded.value`,
    );
    const report = await run();
    expect(report).toMatchObject({ leads_anonymised: 1, lead_retention_months: 6 });

    const old = await row(db, `select name, email, phone, message, user_id, anonymised_at is not null as anonymised from public.leads where id = $1`, [
      w.leads.alice,
    ]);
    expect(old).toEqual({
      name: "Anonymised",
      email: `anonymised-${w.leads.alice.slice(0, 8)}@example.invalid`,
      phone: null,
      message: null,
      user_id: null,
      anonymised: true,
    });
    const kept = await row<{ name: string }>(db, `select name from public.leads where id = $1`, [recent]);
    expect(kept.name).toBe("Recent");

    // Running again changes nothing.
    expect((await run()).leads_anonymised).toBe(0);
  });
});
