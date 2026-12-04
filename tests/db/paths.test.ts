/**
 * The database builds public URLs for automatic 301 redirects
 * (private.destination_path / private.poi_path). They must match the app's
 * route builders exactly, or renamed pages would redirect to 404s.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { andamanPlace, routes } from "@/lib/routes";
import { createTestDb, row, type Db } from "./harness";

let db: Db;
let portBlairId: string;

beforeAll(async () => {
  db = await createTestDb({ seed: true });
  ({ id: portBlairId } = await row<{ id: string }>(
    db,
    "select id from public.destinations where kind = 'place' and slug = 'port-blair'",
  ));
});
afterAll(() => db.close());

describe("database path functions match lib/routes", () => {
  it("destination_path", async () => {
    const { path } = await row<{ path: string }>(db, "select private.destination_path($1) as path", [portBlairId]);
    expect(path).toBe(andamanPlace("port-blair"));

    const { path: region } = await row<{ path: string }>(
      db,
      "select private.destination_path(id) as path from public.destinations where slug = 'andaman-and-nicobar-islands'",
    );
    expect(region).toBe(routes.destination(["india", "andaman-and-nicobar-islands"]));
  });

  it("poi_path for attractions and activities", async () => {
    const attraction = await row<{ path: string }>(
      db,
      "select private.poi_path('attraction', $1, 'cellular-jail') as path",
      [portBlairId],
    );
    expect(attraction.path).toBe(routes.attraction("cellular-jail"));

    const activity = await row<{ path: string }>(
      db,
      "select private.poi_path('activity', $1, 'sea-walk') as path",
      [portBlairId],
    );
    expect(activity.path).toBe(routes.activity("port-blair", "sea-walk"));
  });
});
