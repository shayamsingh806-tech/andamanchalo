/**
 * Phase 5: reviews and stories (spec §9). Column privileges on UGC, the
 * submit → moderate → visible flow, automatic verification, contributor
 * badges and trust, duplicate and network checks for moderators, photo
 * re-moderation and the itinerary behind a story.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, createTestDb, createUser, row, type Db, type Tx } from "./harness";
import { buildWorld, LONG_BODY, type World } from "./world";

let db: Db;
let w: World;

const PERMISSION_DENIED = { code: "42501" };
const DOC = JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "A story." }] }] });

const count = async (tx: Db | Tx, sql: string, params: unknown[] = []) =>
  (await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params)).rows[0]!.n;

/** A published POI to review (each traveller reviews an item once). */
async function newPoi(slug: string): Promise<string> {
  return (
    await row<{ id: string }>(
      db,
      `insert into public.pois (kind, category, destination_id, slug, name, status)
       values ('attraction', 'beach', $1, $2::text, initcap(replace($2::text, '-', ' ')), 'published') returning id`,
      [w.destinations.place, slug],
    )
  ).id;
}

/** Write a review the way the app does: as the user, through RLS and column grants. */
function writeReview(userId: string, poiId: string, body = LONG_BODY, ipHash = "iphash-other") {
  return asUser(db, userId, (tx) =>
    row<{ id: string; status: string; verification: string }>(
      tx,
      `insert into public.reviews (target_type, poi_id, rating, title, body, visited_month, traveller_type, ip_hash)
       values ('poi', $1, 2, 'Too crowded at noon', $2, '2026-11-01', 'friends', $3)
       returning id, status, verification`,
      [poiId, body, ipHash],
    ),
  );
}

async function story(userId: string, status: string, tripId: string | null = null): Promise<string> {
  return (
    await row<{ id: string }>(
      db,
      `insert into public.stories (user_id, title, body, status, trip_id, published_at)
       values ($1, 'A week in the islands', $2, $3::public.moderation_status, $4,
               case when $3::text = 'approved' then now() end) returning id`,
      [userId, DOC, status, tripId],
    )
  ).id;
}

beforeAll(async () => {
  db = await createTestDb();
  w = await buildWorld(db);
});

describe("1. column privileges on reviews and stories", () => {
  it("lets visitors read published reviews but not moderation internals", async () => {
    await asAnon(db, async (tx) => {
      expect(await count(tx, `select id, title, rating, helpful_count, verification from public.reviews`)).toBe(1);
    });
    for (const column of ["ip_hash", "ua_hash", "ai_screen", "ai_flags", "ai_risk", "verification_note", "moderated_by", "verified_lead_id"]) {
      await expect(asAnon(db, (tx) => tx.query(`select ${column} from public.reviews`))).rejects.toMatchObject(PERMISSION_DENIED);
    }
    // `select *` includes them, so it is refused too: the app always lists columns.
    await expect(asAnon(db, (tx) => tx.query(`select * from public.reviews`))).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("keeps them from the author as well", async () => {
    await expect(
      asUser(db, w.users.alice, (tx) => tx.query(`select ai_screen from public.reviews where user_id = $1`, [w.users.alice])),
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(asUser(db, w.users.alice, (tx) => tx.query(`select ip_hash from public.stories`))).rejects.toMatchObject(
      PERMISSION_DENIED,
    );
    await asUser(db, w.users.alice, async (tx) => {
      // The rejection reason is the author's to see.
      expect(await count(tx, `select status, rejection_reason from public.reviews where user_id = $1`, [w.users.alice])).toBe(1);
    });
  });
});

describe("2. submit → moderate → visible", () => {
  it("publishes a review only after a moderator approves it, and hides it again when edited", async () => {
    const poiId = await newPoi("corbyns-cove");
    const review = await writeReview(w.users.alice, poiId);
    expect(review.status).toBe("pending");

    const visible = () => asAnon(db, (tx) => count(tx, `select id from public.reviews where id = $1`, [review.id]));
    expect(await visible()).toBe(0);
    expect(await asUser(db, w.users.alice, (tx) => count(tx, `select id from public.reviews where id = $1`, [review.id]))).toBe(1);

    // Authors can't approve themselves, by column or by RPC.
    await expect(
      asUser(db, w.users.alice, (tx) => tx.query(`update public.reviews set status = 'approved' where id = $1`, [review.id])),
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      asUser(db, w.users.alice, (tx) => tx.query(`select public.moderate_review($1, 'approved')`, [review.id])),
    ).rejects.toMatchObject({ code: "PT403" });

    await asUser(db, w.users.moderator, (tx) => tx.query(`select public.moderate_review($1, 'approved')`, [review.id]));
    expect(await visible()).toBe(1);
    const agg = await row<{ review_count: number; dist_2: number }>(
      db,
      `select review_count, dist_2 from public.rating_aggregates where target_key = $1`,
      [`poi:${poiId}`],
    );
    expect(agg).toEqual({ review_count: 1, dist_2: 1 });

    // Editing sends it back to the queue and out of the aggregate.
    await asUser(db, w.users.alice, (tx) =>
      tx.query(`update public.reviews set body = $2 where id = $1`, [review.id, `${LONG_BODY} Edited.`]),
    );
    expect(await visible()).toBe(0);
    // (With no approved reviews left, the aggregate row goes.)
    expect(await count(db, `select 1 from public.rating_aggregates where target_key = $1`, [`poi:${poiId}`])).toBe(0);
  });

  it("does the same for stories, and removed stories can't be edited", async () => {
    const id = await asUser(db, w.users.bob, (tx) =>
      row<{ id: string; slug: string; status: string }>(
        tx,
        `insert into public.stories (title, body) values ('Neil Island by bicycle', $1) returning id, slug, status`,
        [DOC],
      ),
    );
    expect(id.status).toBe("pending");
    expect(id.slug).toMatch(/^neil-island-by-bicycle-[0-9a-f]{6}$/);
    expect(await asAnon(db, (tx) => count(tx, `select id from public.stories where id = $1`, [id.id]))).toBe(0);

    await asUser(db, w.users.moderator, (tx) => tx.query(`select public.moderate_story($1, 'approved')`, [id.id]));
    expect(await asAnon(db, (tx) => count(tx, `select id, slug, title from public.stories where id = $1`, [id.id]))).toBe(1);

    await asUser(db, w.users.moderator, (tx) => tx.query(`select public.moderate_story($1, 'removed', 'Copied from a blog.')`, [id.id]));
    await expect(
      asUser(db, w.users.bob, (tx) => tx.query(`update public.stories set title = 'Neil Island by bike' where id = $1`, [id.id])),
    ).rejects.toMatchObject({ code: "PT403" });
  });

  it("won't let a story link someone else's trip", async () => {
    await expect(
      asUser(db, w.users.bob, (tx) =>
        tx.query(`insert into public.stories (title, body, trip_id) values ('Borrowed itinerary', $1, $2)`, [DOC, w.trips.alice]),
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });
});

describe("3. automatic verification", () => {
  it("verifies a traveller's reviews when their lead is won, including later reviews", async () => {
    const before = await row<{ verification: string }>(db, `select verification from public.reviews where id = $1`, [w.reviews.alicePending]);
    expect(before.verification).toBe("none");

    await db.query(`update public.leads set status = 'won' where id = $1`, [w.leads.alice]);
    const after = await row<{ verification: string; verified_lead_id: string; verification_note: string }>(
      db,
      `select verification, verified_lead_id, verification_note from public.reviews where id = $1`,
      [w.reviews.alicePending],
    );
    expect(after).toMatchObject({ verification: "lead_match", verified_lead_id: w.leads.alice });
    expect(after.verification_note).toMatch(/^Automatic/);

    // Verification runs after the insert, so read the row back.
    const later = await writeReview(w.users.alice, await newPoi("kala-pathar-beach"));
    expect((await row<{ verification: string }>(db, `select verification from public.reviews where id = $1`, [later.id])).verification).toBe(
      "lead_match",
    );
  });

  it("matches a won lead by sign-in email when it wasn't made from the account", async () => {
    const carol = await createUser(db, "Carol@Test.local");
    const review = await writeReview(carol, await newPoi("vijaynagar-beach"));
    expect(review.verification).toBe("none");
    await db.query(
      `insert into public.leads (name, email, source, consent_version, status)
       values ('Carol', 'carol@test.local', 'contact_form', 'v1', 'won')`,
    );
    expect((await row<{ verification: string }>(db, `select verification from public.reviews where id = $1`, [review.id])).verification).toBe(
      "lead_match",
    );
  });

  it("prefers a confirmed booking, and doesn't override a hand-set verification", async () => {
    await db.query(`insert into public.bookings (user_id, provider, status) values ($1, 'test', 'confirmed')`, [w.users.bob]);
    expect(
      (await row<{ verification: string }>(db, `select verification from public.reviews where id = $1`, [w.reviews.bobApproved])).verification,
    ).toBe("booking_match");

    const dave = await createUser(db, "dave@test.local");
    const review = await writeReview(dave, await newPoi("laxmanpur-beach"));
    await asUser(db, w.users.admin, (tx) =>
      tx.query(`select public.set_review_verification($1, 'manual', 'Checked the ferry ticket.')`, [review.id]),
    );
    await db.query(`insert into public.bookings (user_id, provider, status) values ($1, 'test', 'completed')`, [dave]);
    expect((await row<{ verification: string }>(db, `select verification from public.reviews where id = $1`, [review.id])).verification).toBe(
      "manual",
    );
  });
});

describe("4. contributor badges and trust", () => {
  const badges = async (userId: string) =>
    (await db.query<{ badge: string }>(`select badge from public.user_badges where user_id = $1 order by badge`, [userId])).rows.map((r) => r.badge);
  const trust = async (userId: string) =>
    (await row<{ trust_level: number }>(db, `select trust_level from public.profiles where id = $1`, [userId])).trust_level;

  it("gives verified travellers their badge and raises trust with each published post", async () => {
    // Bob: one approved review (booking-verified above), and a story that was
    // approved (trust 2) and then removed: trust is never lowered automatically.
    expect(await badges(w.users.bob)).toContain("verified_traveller");
    expect(await trust(w.users.bob)).toBe(2);
  });

  it("awards Top contributor at 10 published posts and takes it back below that", async () => {
    const erin = await createUser(db, "erin@test.local");
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) ids.push(await story(erin, "approved"));
    expect(await badges(erin)).toEqual(["top_contributor"]);
    expect(await trust(erin)).toBe(5); // capped
    await db.query(`delete from public.stories where id = $1`, [ids[0]]);
    expect(await badges(erin)).toEqual([]);
    expect(await trust(erin)).toBe(5); // trust is never lowered automatically
  });
});

describe("5. moderation signals", () => {
  it("finds near-duplicate reviews, for moderators only", async () => {
    const frank = await createUser(db, "frank@test.local");
    const copy = await writeReview(frank, w.pois.published, `${LONG_BODY}!`);
    const similar = await asUser(db, w.users.moderator, (tx) =>
      tx.query<{ id: string; similarity: number; same_author: boolean }>(`select * from public.similar_ugc('review', $1)`, [copy.id]),
    );
    const match = similar.rows.find((r) => r.id === w.reviews.bobApproved);
    expect(match?.similarity).toBeGreaterThan(0.8);
    expect(match?.same_author).toBe(false);

    await expect(
      asUser(db, w.users.alice, (tx) => tx.query(`select * from public.similar_ugc('review', $1)`, [copy.id])),
    ).rejects.toMatchObject({ code: "PT403" });
    await expect(asAnon(db, (tx) => tx.query(`select * from public.similar_ugc('review', $1)`, [copy.id]))).rejects.toMatchObject(
      PERMISSION_DENIED,
    );
  });

  it("shows moderators accounts sharing a network and the author's history", async () => {
    // Alice and Bob posted from the same (hashed) network in the world fixture.
    const info = await asUser(db, w.users.moderator, (tx) =>
      row<{ ip_accounts: number; author_approved: number; ai_screen: unknown }>(
        tx,
        `select * from public.ugc_moderation_info('review', array[$1]::uuid[])`,
        [w.reviews.bobApproved],
      ),
    );
    expect(info.ip_accounts).toBe(2);
    expect(info.author_approved).toBe(1);

    await expect(
      asUser(db, w.users.alice, (tx) => tx.query(`select * from public.ugc_moderation_info('review', array[$1]::uuid[])`, [w.reviews.bobApproved])),
    ).rejects.toMatchObject({ code: "PT403" });
    await expect(
      asUser(db, w.users.moderator, (tx) =>
        tx.query(`select * from public.ugc_moderation_info('review', array_fill(gen_random_uuid(), array[101]))`),
      ),
    ).rejects.toMatchObject({ code: "PT422" });
  });
});

describe("6. photos and stories' itineraries", () => {
  it("sends an approved review back to moderation when its author adds a photo", async () => {
    const poiId = await newPoi("merk-bay");
    const review = await writeReview(w.users.bob, poiId);
    await asUser(db, w.users.moderator, (tx) => tx.query(`select public.moderate_review($1, 'approved')`, [review.id]));

    await asUser(db, w.users.bob, async (tx) => {
      const media = await row<{ id: string }>(
        tx,
        `insert into public.media (bucket, path, alt_text, origin, visibility)
         values ('ugc-pending', $1, 'Photo of the bay', 'review', 'private') returning id`,
        [`${w.users.bob}/abcdefgh12.webp`],
      );
      await tx.query(`insert into public.media_attachments (media_id, review_id, role, position) values ($1, $2, 'review_photo', 0)`, [
        media.id,
        review.id,
      ]);
    });
    expect((await row<{ status: string }>(db, `select status from public.reviews where id = $1`, [review.id])).status).toBe("pending");
  });

  it("won't let users record uploads outside their own folder, or as someone else", async () => {
    await expect(
      asUser(db, w.users.bob, (tx) =>
        tx.query(
          `insert into public.media (bucket, path, alt_text, origin, visibility)
           values ('ugc-pending', $1, 'Not my folder', 'review', 'private')`,
          [`${w.users.alice}/abcdefgh12.webp`],
        ),
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED);
    await expect(
      asUser(db, w.users.bob, (tx) =>
        tx.query(
          `insert into public.media (bucket, path, alt_text, origin, visibility, uploaded_by)
           values ('ugc-pending', $1, 'Spoofed owner', 'review', 'private', $2)`,
          [`${w.users.bob}/abcdefgh13.webp`, w.users.alice],
        ),
      ),
    ).rejects.toMatchObject(PERMISSION_DENIED);
  });

  it("shows a story's itinerary only while the story is published and the trip is shared", async () => {
    const published = await story(w.users.alice, "approved", w.trips.alice);
    const pending = await story(w.users.alice, "pending", w.trips.alice);
    const trip = (id: string) => asAnon(db, (tx) => tx.query<{ share_id: string; title: string; days: number }>(`select * from public.get_story_trip($1)`, [id]));

    expect((await trip(published)).rows).toEqual([]); // not shared yet
    await db.query(`update public.trips set is_shared = true where id = $1`, [w.trips.alice]);
    const shared = (await trip(published)).rows;
    expect(shared).toEqual([{ share_id: expect.stringMatching(/^[A-Za-z0-9_-]{16}$/), title: "Havelock weekend", days: 1 }]);
    expect((await trip(pending)).rows).toEqual([]);
  });
});
