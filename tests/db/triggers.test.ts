/**
 * Triggers and RPCs: derived data, redirects, queues, counters, quotas, audit.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { as, asAnon, asService, asUser, createTestDb, createUser, row, type Db } from "./harness";
import { buildWorld, LONG_BODY, type World } from "./world";

let db: Db;
let w: World;

// Fresh database per test: these tests mutate shared rows heavily.
beforeEach(async () => {
  db = await createTestDb();
  w = await buildWorld(db);
});

const resolve = async (path: string) =>
  (await db.query<{ to_path: string; status_code: number }>(`select * from public.resolve_redirect($1)`, [path]))
    .rows[0] ?? null;

describe("sign-up", () => {
  it("creates a profile, private row and base role", async () => {
    const id = await createUser(db, "Rahul.K+trips@example.com");
    const profile = await row<{ username: string; display_name: string }>(
      db,
      `select username, display_name from public.profiles where id = $1`,
      [id],
    );
    expect(profile.username).toMatch(/^rahulktrips_[0-9a-f]{8}$/);
    expect(profile.display_name.length).toBeGreaterThan(0);
    const roles = await db.query(`select role from public.user_roles where user_id = $1`, [id]);
    expect(roles.rows).toEqual([{ role: "user" }]);
    const priv = await db.query(`select 1 from public.profile_private where user_id = $1`, [id]);
    expect(priv.rows).toHaveLength(1);
  });
});

describe("trips", () => {
  it("derives poi_ids from the plan and ignores junk ids", async () => {
    const plan = {
      days: [
        { items: [{ poi_id: w.pois.published }, { poi_id: "not-a-uuid" }, { custom: "Lunch" }] },
        { items: [{ poi_id: w.pois.published }] },
        { items: "broken" },
      ],
    };
    const trip = await asUser(db, w.users.bob, (tx) =>
      row<{ poi_ids: string[] }>(
        tx,
        `insert into public.trips (title, inputs, plan) values ('t', '{}', $1) returning poi_ids`,
        [JSON.stringify(plan)],
      ),
    );
    expect(trip.poi_ids).toEqual([w.pois.published]);
  });
});

describe("quote leads", () => {
  const insert = (snapshot: unknown) =>
    asService(db, (tx) =>
      tx.query(
        `insert into public.leads (name, email, source, consent_version, trip_snapshot)
         values ('Asha', 'asha@example.com', 'itinerary_quote', 'quote-test', $1)`,
        [snapshot === null ? null : JSON.stringify(snapshot)],
      ),
    );

  it("accepts a trip snapshot object and none at all", async () => {
    await insert({ inputs: {}, plan: { days: [] } });
    await insert(null);
    const { n } = await row<{ n: number }>(db, `select count(*)::int as n from public.leads where source = 'itinerary_quote'`);
    expect(n).toBe(2);
  });

  it("rejects oversized or non-object snapshots", async () => {
    await expect(insert({ blob: "x".repeat(300_000) })).rejects.toThrow(/leads_trip_snapshot_size/);
    await expect(insert(["not", "an", "object"])).rejects.toThrow(/leads_trip_snapshot_size/);
  });
});

describe("redirects", () => {
  it("adds a 301 when a published POI slug changes, and collapses chains", async () => {
    await db.query(`update public.pois set slug = 'radhanagar' where id = $1`, [w.pois.published]);
    expect(await resolve("/attractions/radhanagar-beach")).toEqual({ to_path: "/attractions/radhanagar", status_code: 301 });

    await db.query(`update public.pois set slug = 'beach-7' where id = $1`, [w.pois.published]);
    expect(await resolve("/attractions/radhanagar-beach")).toEqual({ to_path: "/attractions/beach-7", status_code: 301 });
    expect(await resolve("/attractions/radhanagar")).toEqual({ to_path: "/attractions/beach-7", status_code: 301 });

    // Renaming back must not leave a loop.
    await db.query(`update public.pois set slug = 'radhanagar-beach' where id = $1`, [w.pois.published]);
    expect(await resolve("/attractions/radhanagar-beach")).toBeNull();
    expect(await resolve("/attractions/beach-7")).toEqual({ to_path: "/attractions/radhanagar-beach", status_code: 301 });
    const loops = await db.query(`select 1 from public.redirects where from_path = to_path`);
    expect(loops.rows).toHaveLength(0);
  });

  it("uses prefix redirects for destinations so deeper pages follow", async () => {
    await db.query(`update public.destinations set slug = 'swaraj-dweep' where id = $1`, [w.destinations.place]);
    expect(await resolve("/destinations/india/andaman-and-nicobar-islands/havelock-island/reviews")).toEqual({
      to_path: "/destinations/india/andaman-and-nicobar-islands/swaraj-dweep/reviews",
      status_code: 301,
    });
    expect(await resolve("/things-to-do/havelock-island/scuba-diving")).toEqual({
      to_path: "/things-to-do/swaraj-dweep/scuba-diving",
      status_code: 301,
    });
    // a different path that merely shares the prefix text is not redirected
    expect(await resolve("/destinations/india/andaman-and-nicobar-islands/havelock-island-north")).toBeNull();
  });

  it("does not create redirects for content that was never public", async () => {
    await db.query(`update public.destinations set slug = 'shaheed-dweep' where id = $1`, [w.destinations.draftPlace]);
    const { rows } = await db.query(`select 1 from public.redirects`);
    expect(rows).toHaveLength(0);
  });
});

describe("embedding queue", () => {
  it("enqueues upserts on publish and a delete on unpublish, deduplicated", async () => {
    await db.query(`delete from public.embedding_jobs`);
    await db.query(`update public.pois set status = 'published' where id = $1`, [w.pois.draft]);
    await db.query(`update public.pois set name = 'Elephant Beach (edited)' where id = $1`, [w.pois.draft]);
    let jobs = await db.query<{ action: string }>(
      `select action from public.embedding_jobs where entity_id = $1 and status = 'pending'`,
      [w.pois.draft],
    );
    expect(jobs.rows).toEqual([{ action: "upsert" }]);

    await db.query(`update public.pois set status = 'archived' where id = $1`, [w.pois.draft]);
    jobs = await db.query(`select action from public.embedding_jobs where entity_id = $1 and status = 'pending'`, [
      w.pois.draft,
    ]);
    expect(jobs.rows).toEqual([{ action: "delete" }]);
  });

  it("re-indexes descendants when a destination's URL changes", async () => {
    await db.query(`delete from public.embedding_jobs`);
    await db.query(`update public.destinations set slug = 'andamans' where id = $1`, [w.destinations.region]);
    const { rows } = await db.query<{ entity_type: string; entity_id: string }>(
      `select entity_type, entity_id from public.embedding_jobs order by entity_type`,
    );
    expect(rows).toEqual(
      expect.arrayContaining([
        { entity_type: "destination", entity_id: w.destinations.region },
        { entity_type: "destination", entity_id: w.destinations.place },
        { entity_type: "poi", entity_id: w.pois.published },
      ]),
    );
  });

  it("lets only the service role claim jobs", async () => {
    const claimed = await asService(db, (tx) => tx.query(`select * from public.claim_embedding_jobs(5)`));
    expect(claimed.rows.length).toBeGreaterThan(0);
    expect(claimed.rows.every((j) => (j as { status: string }).status === "processing")).toBe(true);
    await expect(
      asUser(db, w.users.admin, (tx) => tx.query(`select * from public.claim_embedding_jobs(5)`)),
    ).rejects.toMatchObject({ code: "42501" });
  });
});

describe("reviews", () => {
  it("send an edited approved review back to moderation", async () => {
    await asUser(db, w.users.bob, (tx) =>
      tx.query(`update public.reviews set body = $2 where id = $1`, [w.reviews.bobApproved, `${LONG_BODY} Updated.`]),
    );
    const r = await row<{ status: string; edited_at: Date | null }>(
      db,
      `select status, edited_at from public.reviews where id = $1`,
      [w.reviews.bobApproved],
    );
    expect(r.status).toBe("pending");
    expect(r.edited_at).not.toBeNull();
  });

  it("maintain rating aggregates on moderation", async () => {
    const key = `poi:${w.pois.published}`;
    // Bob's review was inserted already approved by the superuser.
    let agg = await row<{ review_count: number; rating_avg: string; dist_5: number; best_month: number }>(
      db,
      `select review_count, rating_avg, dist_5, best_month from public.rating_aggregates where target_key = $1`,
      [key],
    );
    expect(agg).toEqual({ review_count: 1, rating_avg: "5.00", dist_5: 1, best_month: 1 });

    const aliceReview = await asUser(db, w.users.alice, (tx) =>
      row<{ id: string }>(
        tx,
        `insert into public.reviews (target_type, poi_id, rating, rating_safety, title, body, visited_month, traveller_type)
         values ('poi', $1, 2, 4, 'Too crowded', $2, '2026-03-01', 'friends') returning id`,
        [w.pois.published, LONG_BODY],
      ),
    );
    await asUser(db, w.users.moderator, (tx) => tx.query(`select public.moderate_review($1, 'approved')`, [aliceReview.id]));

    agg = await row(
      db,
      `select review_count, rating_avg, dist_5, best_month from public.rating_aggregates where target_key = $1`,
      [key],
    );
    expect(agg).toEqual({ review_count: 2, rating_avg: "3.50", dist_5: 1, best_month: 1 });

    await db.query(`delete from public.reviews where poi_id = $1`, [w.pois.published]);
    const gone = await db.query(`select 1 from public.rating_aggregates where target_key = $1`, [key]);
    expect(gone.rows).toHaveLength(0);
  });

  it("keep helpful_count and report_count in sync", async () => {
    await asUser(db, w.users.alice, async (tx) => {
      await tx.query(`insert into public.review_votes (review_id) values ($1)`, [w.reviews.bobApproved]);
      await tx.query(`insert into public.content_reports (review_id, reason) values ($1, 'spam')`, [
        w.reviews.bobApproved,
      ]);
    });
    let r = await row<{ helpful_count: number; report_count: number }>(
      db,
      `select helpful_count, report_count from public.reviews where id = $1`,
      [w.reviews.bobApproved],
    );
    expect(r).toEqual({ helpful_count: 1, report_count: 1 });

    await asUser(db, w.users.alice, (tx) =>
      tx.query(`delete from public.review_votes where review_id = $1`, [w.reviews.bobApproved]),
    );
    r = await row(db, `select helpful_count, report_count from public.reviews where id = $1`, [w.reviews.bobApproved]);
    expect(r.helpful_count).toBe(0);

    // Removing the review closes its open reports.
    await asUser(db, w.users.moderator, (tx) =>
      tx.query(`select public.moderate_review($1, 'removed', 'Spam link')`, [w.reviews.bobApproved]),
    );
    const report = await row<{ status: string }>(db, `select status from public.content_reports`);
    expect(report.status).toBe("actioned");

    // ...and the author can no longer edit it.
    await expect(
      asUser(db, w.users.bob, (tx) =>
        tx.query(`update public.reviews set title = 'Back again' where id = $1`, [w.reviews.bobApproved]),
      ),
    ).rejects.toMatchObject({ code: "PT403" });
  });

  it("reject future visit months", async () => {
    await expect(
      asUser(db, w.users.alice, (tx) =>
        tx.query(
          `insert into public.reviews (target_type, poi_id, rating, title, body, visited_month, traveller_type)
           values ('poi', $1, 4, 'Time travel', $2, date_trunc('month', now() + interval '2 months')::date, 'solo')`,
          [w.pois.published, LONG_BODY],
        ),
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("allow at most 6 photos", async () => {
    const addPhoto = (i: number) =>
      asUser(db, w.users.bob, async (tx) => {
        const media = await row<{ id: string }>(
          tx,
          `insert into public.media (bucket, path, alt_text, origin) values ('ugc-pending', $1, 'Beach photo', 'review')
           returning id`,
          [`${w.users.bob}/p${i}.jpg`],
        );
        await tx.query(
          `insert into public.media_attachments (media_id, review_id, role, position) values ($1, $2, 'review_photo', $3)`,
          [media.id, w.reviews.bobApproved, i],
        );
      });
    for (let i = 0; i < 6; i++) await addPhoto(i);
    await expect(addPhoto(6)).rejects.toMatchObject({ code: "PT422" });
    const n = await row<{ n: number }>(db, `select count(*)::int as n from public.media_attachments`);
    expect(n.n).toBe(6);
  });
});

describe("stories", () => {
  it("get a slug from the title and a daily quota", async () => {
    const insert = `insert into public.stories (title, body) values ($1, '{"type":"doc"}') returning slug`;
    const first = await asUser(db, w.users.alice, (tx) => row<{ slug: string }>(tx, insert, ["Sunrise at Kālāpathar!"]));
    expect(first.slug).toMatch(/^sunrise-at-kalapathar-[0-9a-f]{6}$/);

    await asUser(db, w.users.alice, (tx) => tx.query(insert, ["Second story here"]));
    await asUser(db, w.users.alice, (tx) => tx.query(insert, ["Third story here"]));
    await expect(asUser(db, w.users.alice, (tx) => tx.query(insert, ["Fourth story here"]))).rejects.toMatchObject({
      code: "PT429",
    });
  });

  it("are blocked for banned users", async () => {
    await db.query(`update public.profiles set is_banned = true where id = $1`, [w.users.bob]);
    await expect(
      asUser(db, w.users.bob, (tx) =>
        tx.query(`insert into public.stories (title, body) values ('Banned story', '{}')`),
      ),
    ).rejects.toMatchObject({ code: "PT403" });
  });
});

describe("audit log", () => {
  it("records editor changes as a diff and is append-only", async () => {
    await asUser(db, w.users.editor, (tx) =>
      tx.query(`update public.destinations set summary = 'Draft summary' where id = $1`, [w.destinations.place]),
    );
    const entry = await row<{ actor_id: string; action: string; diff: Record<string, unknown> }>(
      db,
      `select actor_id, action, diff from public.audit_log
       where entity_type = 'destinations' and entity_id = $1 and action = 'update'`,
      [w.destinations.place],
    );
    expect(entry.actor_id).toBe(w.users.editor);
    // updated_by is stamped from the signed-in editor (Phase 6), so it shows in the diff too.
    expect(entry.diff).toEqual({
      summary: { old: null, new: "Draft summary" },
      updated_by: { old: null, new: w.users.editor },
    });

    await expect(db.query(`update public.audit_log set action = 'x'`)).rejects.toThrow(/append-only/);
    await expect(db.query(`delete from public.audit_log`)).rejects.toThrow(/append-only/);
  });
});

describe("RPCs", () => {
  it("rate_limit_hit counts within a window (service role only)", async () => {
    const hit = () =>
      asService(db, (tx) =>
        row<{ allowed: boolean; remaining: number }>(tx, `select * from public.rate_limit_hit('search:ip1', 2, 3600)`),
      );
    expect(await hit()).toMatchObject({ allowed: true, remaining: 1 });
    expect(await hit()).toMatchObject({ allowed: true, remaining: 0 });
    expect(await hit()).toMatchObject({ allowed: false, remaining: 0 });
    await expect(
      asAnon(db, (tx) => tx.query(`select * from public.rate_limit_hit('x', 1, 60)`)),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("export_my_data returns the caller's data without internal fields", async () => {
    const data = await asUser(db, w.users.alice, (tx) =>
      row<{ d: Record<string, unknown[]> & { profile: { id: string } } }>(tx, `select public.export_my_data() as d`),
    );
    expect(data.d.profile.id).toBe(w.users.alice);
    expect(data.d.reviews).toHaveLength(1);
    expect(data.d.reviews[0]).not.toHaveProperty("ip_hash");
    expect(data.d.trips).toHaveLength(1);
    expect(data.d.enquiries).toHaveLength(1);
    await expect(asAnon(db, (tx) => tx.query(`select public.export_my_data()`))).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("respond_to_review is editor-only and needs an approved review", async () => {
    await asUser(db, w.users.editor, (tx) =>
      tx.query(`select public.respond_to_review($1, 'Thank you for visiting!')`, [w.reviews.bobApproved]),
    );
    await expect(
      asUser(db, w.users.editor, (tx) =>
        tx.query(`select public.respond_to_review($1, 'Thanks')`, [w.reviews.alicePending]),
      ),
    ).rejects.toMatchObject({ code: "PT422" });
    await expect(
      asUser(db, w.users.alice, (tx) => tx.query(`select public.respond_to_review($1, 'Hi')`, [w.reviews.bobApproved])),
    ).rejects.toMatchObject({ code: "PT403" });
    await asAnon(db, async (tx) => {
      const { rows } = await tx.query(`select body from public.review_responses`);
      expect(rows).toEqual([{ body: "Thank you for visiting!" }]);
    });
  });

  it("set_review_verification is admin-only", async () => {
    await expect(
      asUser(db, w.users.moderator, (tx) =>
        tx.query(`select public.set_review_verification($1, 'manual', 'Checked invoice')`, [w.reviews.bobApproved]),
      ),
    ).rejects.toMatchObject({ code: "PT403" });
    await as(db, { role: "authenticated", sub: w.users.admin }, (tx) =>
      tx.query(`select public.set_review_verification($1, 'manual', 'Checked invoice')`, [w.reviews.bobApproved]),
    );
    const agg = await row<{ verified_count: number }>(
      db,
      `select verified_count from public.rating_aggregates where target_key = $1`,
      [`poi:${w.pois.published}`],
    );
    expect(agg.verified_count).toBe(1);
  });
});
