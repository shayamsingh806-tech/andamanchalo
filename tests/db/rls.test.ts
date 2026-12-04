/**
 * RLS test matrix from docs/DATABASE-SCHEMA.md §6 ("RLS test matrix").
 * Runs against PGlite with a Supabase-compatible shim (see harness.ts).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, createTestDb, row, type Db } from "./harness";
import { buildWorld, LONG_BODY, type World } from "./world";

let db: Db;
let w: World;

const count = async (tx: { query: Db["query"] }, sql: string, params: unknown[] = []) =>
  (await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params)).rows[0]!.n;

const PERMISSION_DENIED = { code: "42501" };

beforeAll(async () => {
  db = await createTestDb();
  w = await buildWorld(db);
});

describe("1. anonymous visitors", () => {
  it("see only published editorial content", async () => {
    await asAnon(db, async (tx) => {
      const slugs = (await tx.query<{ slug: string }>(`select slug from public.destinations order by slug`)).rows.map(
        (r) => r.slug,
      );
      expect(slugs).toEqual(["andaman-and-nicobar-islands", "havelock-island", "india"]);
      expect(await count(tx, `select 1 from public.pois`)).toBe(1);
    });
  });

  it("see only approved reviews", async () => {
    await asAnon(db, async (tx) => {
      const ids = (await tx.query<{ id: string }>(`select id from public.reviews`)).rows.map((r) => r.id);
      expect(ids).toEqual([w.reviews.bobApproved]);
    });
  });

  it("cannot read trips, leads, private profiles, roles or logs", async () => {
    await asAnon(db, async (tx) => {
      for (const table of [
        "trips", "leads", "lead_activities", "profile_private", "user_roles",
        "search_logs", "ai_requests", "audit_log", "bookings", "content_reports",
      ]) {
        expect(await count(tx, `select 1 from public.${table}`), table).toBe(0);
      }
    });
  });

  it("have no access at all to service-only tables", async () => {
    for (const table of ["embedding_jobs", "search_cache", "rate_limits", "email_log"]) {
      await expect(asAnon(db, (tx) => tx.query(`select 1 from public.${table}`)), table).rejects.toMatchObject(
        PERMISSION_DENIED,
      );
    }
  });

  it("cannot write anything directly (forms go through server actions)", async () => {
    await expect(
      asAnon(db, (tx) =>
        tx.query(
          `insert into public.leads (name, email, source, consent_version) values ('x', 'x@y.zz', 'contact_form', 'v1')`,
        ),
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      asAnon(db, (tx) =>
        tx.query(`insert into public.content_reports (review_id, reason) values ($1, 'spam')`, [w.reviews.bobApproved]),
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      asAnon(db, (tx) => tx.query(`update public.destinations set name = 'Hacked'`)),
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });
});

describe("2. signed-in users and other users' data", () => {
  it("only see their own trips, private profile and pending reviews", async () => {
    // Bob writes a pending review Alice must not see.
    await row(
      db,
      `insert into public.reviews (user_id, target_type, destination_id, rating, title, body, visited_month, traveller_type)
       values ($1, 'destination', $2, 3, 'Bob pending', $3, '2026-01-01', 'solo') returning id`,
      [w.users.bob, w.destinations.place, LONG_BODY],
    );

    await asUser(db, w.users.alice, async (tx) => {
      expect(await count(tx, `select 1 from public.trips`)).toBe(1);
      const own = await tx.query<{ user_id: string }>(`select user_id from public.profile_private`);
      expect(own.rows).toEqual([{ user_id: w.users.alice }]);
      const reviewTitles = (await tx.query<{ title: string }>(`select title from public.reviews`)).rows.map(
        (r) => r.title,
      );
      expect(reviewTitles).not.toContain("Bob pending");
      expect(await count(tx, `select 1 from public.reviews where id = $1`, [w.reviews.alicePending])).toBe(1);
      expect(await count(tx, `select 1 from public.leads`)).toBe(0);
    });

    await asUser(db, w.users.bob, async (tx) => {
      expect(await count(tx, `select 1 from public.trips`)).toBe(0);
    });
  });

  it("cannot edit someone else's review or profile", async () => {
    await asUser(db, w.users.alice, async (tx) => {
      const r1 = await tx.query(`update public.reviews set title = 'Edited by Alice' where id = $1`, [
        w.reviews.bobApproved,
      ]);
      expect(r1.affectedRows).toBe(0);
      const r2 = await tx.query(`update public.profiles set display_name = 'Pwned' where id = $1`, [w.users.bob]);
      expect(r2.affectedRows).toBe(0);
      const r3 = await tx.query(`update public.profiles set display_name = 'Alice A' where id = $1`, [w.users.alice]);
      expect(r3.affectedRows).toBe(1);
    });
  });

  it("cannot set privileged columns on their own content", async () => {
    for (const stmt of [
      `update public.reviews set status = 'approved' where id = $1`,
      `update public.reviews set verification = 'manual' where id = $1`,
      `update public.reviews set helpful_count = 99 where id = $1`,
      `update public.reviews set user_id = gen_random_uuid() where id = $1`,
    ]) {
      await expect(
        asUser(db, w.users.alice, (tx) => tx.query(stmt, [w.reviews.alicePending])),
        stmt,
      ).rejects.toMatchObject(PERMISSION_DENIED);
    }
    await expect(
      asUser(db, w.users.alice, (tx) =>
        tx.query(`update public.profiles set trust_level = 10, is_banned = false where id = $1`, [w.users.alice]),
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      asUser(db, w.users.alice, (tx) =>
        tx.query(
          `insert into public.reviews (target_type, poi_id, rating, title, body, visited_month, traveller_type, status)
           values ('poi', $1, 5, 'Self-approved', $2, '2026-01-01', 'solo', 'approved')`,
          [w.pois.published, LONG_BODY],
        ),
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("cannot give themselves a role", async () => {
    await expect(
      asUser(db, w.users.alice, (tx) =>
        tx.query(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [w.users.alice]),
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      asUser(db, w.users.alice, (tx) => tx.query(`select public.admin_set_role($1, 'admin', true)`, [w.users.alice])),
    ).rejects.toMatchObject({ code: "PT403" });
  });

  it("cannot write a review on behalf of someone else", async () => {
    await expect(
      asUser(db, w.users.alice, (tx) =>
        tx.query(
          `insert into public.reviews (user_id, target_type, poi_id, rating, title, body, visited_month, traveller_type)
           values ($1, 'poi', $2, 1, 'Fake', $3, '2026-01-01', 'solo')`,
          [w.users.bob, w.pois.published, LONG_BODY],
        ),
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED); // user_id is not an insertable column
  });
});

describe("3. votes and duplicate reviews", () => {
  it("cannot vote on their own review", async () => {
    await expect(
      asUser(db, w.users.bob, (tx) =>
        tx.query(`insert into public.review_votes (review_id) values ($1)`, [w.reviews.bobApproved]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("can vote once on someone else's approved review", async () => {
    await asUser(db, w.users.alice, (tx) =>
      tx.query(`insert into public.review_votes (review_id) values ($1)`, [w.reviews.bobApproved]),
    );
    await expect(
      asUser(db, w.users.alice, (tx) =>
        tx.query(`insert into public.review_votes (review_id) values ($1)`, [w.reviews.bobApproved]),
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("cannot vote on a review that is not approved", async () => {
    await expect(
      asUser(db, w.users.bob, (tx) =>
        tx.query(`insert into public.review_votes (review_id) values ($1)`, [w.reviews.alicePending]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("cannot review the same item twice", async () => {
    const insert = `insert into public.reviews (target_type, poi_id, rating, title, body, visited_month, traveller_type)
                    values ('poi', $1, 4, 'Great beach', $2, '2026-02-01', 'family')`;
    await asUser(db, w.users.alice, (tx) => tx.query(insert, [w.pois.published, LONG_BODY]));
    await expect(
      asUser(db, w.users.alice, (tx) => tx.query(insert, [w.pois.published, LONG_BODY])),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("cannot review unpublished items", async () => {
    await expect(
      asUser(db, w.users.bob, (tx) =>
        tx.query(
          `insert into public.reviews (target_type, poi_id, rating, title, body, visited_month, traveller_type)
           values ('poi', $1, 4, 'Draft beach', $2, '2026-02-01', 'family')`,
          [w.pois.draft, LONG_BODY],
        ),
      ),
    ).rejects.toMatchObject({ code: "PT422" });
  });
});

describe("4. moderators", () => {
  it("approve and reject through the RPC", async () => {
    await asUser(db, w.users.moderator, async (tx) => {
      expect(await count(tx, `select 1 from public.reviews where status = 'pending'`)).toBeGreaterThan(0);
      await tx.query(`select public.moderate_review($1, 'approved')`, [w.reviews.alicePending]);
    });
    const r = await row<{ status: string; moderated_by: string; published_at: Date | null }>(
      db,
      `select status, moderated_by, published_at from public.reviews where id = $1`,
      [w.reviews.alicePending],
    );
    expect(r.status).toBe("approved");
    expect(r.moderated_by).toBe(w.users.moderator);
    expect(r.published_at).not.toBeNull();

    await expect(
      asUser(db, w.users.moderator, (tx) => tx.query(`select public.moderate_review($1, 'rejected')`, [w.reviews.alicePending])),
    ).rejects.toMatchObject({ code: "PT422" }); // reason required
  });

  it("cannot edit editorial content or read leads", async () => {
    await asUser(db, w.users.moderator, async (tx) => {
      const res = await tx.query(`update public.destinations set name = 'Renamed'`);
      expect(res.affectedRows).toBe(0);
      expect(await count(tx, `select 1 from public.leads`)).toBe(0);
    });
    await expect(
      asUser(db, w.users.moderator, (tx) =>
        tx.query(`insert into public.tags (slug, name, kind) values ('x-tag', 'X tag', 'interest')`),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("is the only non-admin role that can moderate", async () => {
    for (const user of ["alice", "editor"] as const) {
      await expect(
        asUser(db, w.users[user], (tx) =>
          tx.query(`select public.moderate_review($1, 'removed', 'spam')`, [w.reviews.bobApproved]),
        ),
        user,
      ).rejects.toMatchObject({ code: "PT403" });
    }
  });
});

describe("5. editors and admins", () => {
  it("editors create and publish content", async () => {
    await asUser(db, w.users.editor, async (tx) => {
      await tx.query(
        `insert into public.pois (kind, category, destination_id, slug, name, status)
         values ('attraction', 'beach', $1, 'kalapathar-beach', 'Kalapathar Beach', 'published')`,
        [w.destinations.place],
      );
      const res = await tx.query(`update public.destinations set status = 'published' where id = $1`, [
        w.destinations.draftPlace,
      ]);
      expect(res.affectedRows).toBe(1);
    });
    const r = await row<{ published_at: Date | null }>(db, `select published_at from public.destinations where id = $1`, [
      w.destinations.draftPlace,
    ]);
    expect(r.published_at).not.toBeNull();
  });

  it("editors cannot change roles, read leads or hard-delete", async () => {
    await expect(
      asUser(db, w.users.editor, (tx) => tx.query(`select public.admin_set_role($1, 'editor', true)`, [w.users.bob])),
    ).rejects.toMatchObject({ code: "PT403" });
    await asUser(db, w.users.editor, async (tx) => {
      expect(await count(tx, `select 1 from public.leads`)).toBe(0);
      const res = await tx.query(`delete from public.pois where id = $1`, [w.pois.draft]);
      expect(res.affectedRows).toBe(0);
    });
  });

  it("editors manage taxonomy and redirects; only admins change settings and partners", async () => {
    await asUser(db, w.users.editor, async (tx) => {
      await tx.query(`insert into public.tags (slug, name, kind) values ('editor-tag', 'Editor tag', 'interest')`);
      expect((await tx.query(`update public.tags set name = 'Renamed tag' where slug = 'editor-tag'`)).affectedRows).toBe(1);
      expect((await tx.query(`delete from public.tags where slug = 'editor-tag'`)).affectedRows).toBe(1);
      await tx.query(`insert into public.redirects (from_path, to_path) values ('/old-editor', '/new-editor')`);
      expect((await tx.query(`delete from public.redirects where from_path = '/old-editor'`)).affectedRows).toBe(1);
      // Editors can't touch admin-only tables: updates match nothing...
      expect((await tx.query(`update public.site_settings set is_public = true`)).affectedRows).toBe(0);
    });
    // ...and inserts are refused outright.
    await expect(
      asUser(db, w.users.editor, (tx) =>
        tx.query(`insert into public.site_settings (key, value, is_public) values ('x', '{}', false)`),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(db, w.users.alice, (tx) => tx.query(`insert into public.redirects (from_path, to_path) values ('/a', '/b')`)),
    ).rejects.toThrow(/row-level security/);

    await asUser(db, w.users.admin, async (tx) => {
      await tx.query(`insert into public.site_settings (key, value, is_public) values ('admin_test', '{}', false)`);
      expect((await tx.query(`update public.site_settings set value = '{"a": 1}' where key = 'admin_test'`)).affectedRows).toBe(1);
      expect((await tx.query(`delete from public.site_settings where key = 'admin_test'`)).affectedRows).toBe(1);
    });
  });

  it("admins can do all of it, and it is audited", async () => {
    await asUser(db, w.users.admin, async (tx) => {
      expect(await count(tx, `select 1 from public.leads`)).toBe(1);
      await tx.query(`select public.admin_set_role($1, 'moderator', true)`, [w.users.bob]);
      const res = await tx.query(`delete from public.pois where id = $1`, [w.pois.draft]);
      expect(res.affectedRows).toBe(1);
    });
    const audit = await row<{ actor_id: string; action: string }>(
      db,
      `select actor_id, action from public.audit_log where entity_type = 'user_roles' and entity_id = $1`,
      [w.users.bob],
    );
    expect(audit).toEqual({ actor_id: w.users.admin, action: "insert" });

    await expect(
      asUser(db, w.users.admin, (tx) => tx.query(`select public.admin_set_role($1, 'admin', false)`, [w.users.admin])),
    ).rejects.toMatchObject({ code: "PT422" }); // cannot lock yourself out
  });
});

describe("6. shared trips", () => {
  it("are readable only through get_shared_trip with the right token", async () => {
    const { share_id: shareId } = await asUser(db, w.users.alice, async (tx) =>
      row<{ share_id: string }>(tx, `update public.trips set is_shared = true where id = $1 returning share_id`, [
        w.trips.alice,
      ]),
    );
    expect(shareId).toMatch(/^[A-Za-z0-9_-]{16}$/);

    await asUser(db, w.users.bob, async (tx) => {
      expect(await count(tx, `select 1 from public.trips where id = $1`, [w.trips.alice])).toBe(0);
    });

    await asAnon(db, async (tx) => {
      const ok = await row<{ trip: { title: string; owner_id?: string } | null }>(
        tx,
        `select public.get_shared_trip($1) as trip`,
        [shareId],
      );
      expect(ok.trip?.title).toBe("Havelock weekend");
      expect(ok.trip).not.toHaveProperty("owner_id");
      const wrong = await row<{ trip: unknown }>(tx, `select public.get_shared_trip($1) as trip`, ["A".repeat(16)]);
      expect(wrong.trip).toBeNull();
      const junk = await row<{ trip: unknown }>(tx, `select public.get_shared_trip($1) as trip`, ["' or 1=1 --"]);
      expect(junk.trip).toBeNull();
    });

    // Turning sharing off kills the link.
    await asUser(db, w.users.alice, (tx) =>
      tx.query(`update public.trips set is_shared = false where id = $1`, [w.trips.alice]),
    );
    await asAnon(db, async (tx) => {
      const gone = await row<{ trip: unknown }>(tx, `select public.get_shared_trip($1) as trip`, [shareId]);
      expect(gone.trip).toBeNull();
    });
  });
});
