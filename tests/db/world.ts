/**
 * A small, fully-known dataset for RLS and trigger tests: one user per role,
 * a published destination tree with one draft place, published + draft POIs,
 * one approved and one pending review, a trip and a lead. Created as the
 * superuser, so it bypasses RLS and the user-facing triggers.
 */
import { createUser, row, type Db } from "./harness";

export const LONG_BODY =
  "We spent a whole afternoon here and it was calm, clean and easy to reach from the jetty area.";

export async function buildWorld(db: Db) {
  const admin = await createUser(db, "admin@test.local", ["admin"]);
  const editor = await createUser(db, "editor@test.local", ["editor"]);
  const moderator = await createUser(db, "mod@test.local", ["moderator"]);
  const alice = await createUser(db, "alice@test.local");
  const bob = await createUser(db, "bob@test.local");

  const dest = async (kind: string, parent: string | null, slug: string, status = "published") =>
    (
      await row<{ id: string }>(
        db,
        `insert into public.destinations (kind, parent_id, slug, name, status)
         values ($1, $2, $3::text, initcap(replace($3::text, '-', ' ')), $4) returning id`,
        [kind, parent, slug, status],
      )
    ).id;

  const country = await dest("country", null, "india");
  const region = await dest("region", country, "andaman-and-nicobar-islands");
  const place = await dest("place", region, "havelock-island");
  const draftPlace = await dest("place", region, "neil-island", "draft");

  const poi = async (slug: string, status: string, kind = "attraction", destinationId = place) =>
    (
      await row<{ id: string }>(
        db,
        `insert into public.pois (kind, category, destination_id, slug, name, status)
         values ($1, 'beach', $2, $3::text, initcap(replace($3::text, '-', ' ')), $4) returning id`,
        [kind, destinationId, slug, status],
      )
    ).id;

  const publishedPoi = await poi("radhanagar-beach", "published");
  const draftPoi = await poi("elephant-beach", "draft");

  const review = async (userId: string, status: string, target: { poi?: string; destination?: string }) =>
    (
      await row<{ id: string }>(
        db,
        `insert into public.reviews (user_id, target_type, poi_id, destination_id, rating, title, body,
                                     visited_month, traveller_type, status, ip_hash)
         values ($1, $2, $3, $4, 5, 'Lovely and calm', $5, '2026-01-01', 'couple', $6, 'iphash')
         returning id`,
        [userId, target.poi ? "poi" : "destination", target.poi ?? null, target.destination ?? null, LONG_BODY, status],
      )
    ).id;

  // Bob's review of the published POI is approved; Alice's review of the place is pending.
  const bobApprovedReview = await review(bob, "approved", { poi: publishedPoi });
  const alicePendingReview = await review(alice, "pending", { destination: place });

  const aliceTrip = (
    await row<{ id: string }>(
      db,
      `insert into public.trips (owner_id, title, inputs, plan)
       values ($1, 'Havelock weekend', '{"days": 2}', $2) returning id`,
      [alice, JSON.stringify({ days: [{ day: 1, items: [{ poi_id: publishedPoi, slot: "morning" }] }] })],
    )
  ).id;

  const lead = (
    await row<{ id: string }>(
      db,
      `insert into public.leads (user_id, name, email, source, consent_version)
       values ($1, 'Alice', 'alice@test.local', 'contact_form', 'v1') returning id`,
      [alice],
    )
  ).id;

  return {
    users: { admin, editor, moderator, alice, bob },
    destinations: { country, region, place, draftPlace },
    pois: { published: publishedPoi, draft: draftPoi },
    reviews: { bobApproved: bobApprovedReview, alicePending: alicePendingReview },
    trips: { alice: aliceTrip },
    leads: { alice: lead },
  };
}

export type World = Awaited<ReturnType<typeof buildWorld>>;
