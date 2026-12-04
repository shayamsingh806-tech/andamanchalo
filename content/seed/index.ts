/**
 * Loads the typed editorial seed into the database. Works with any SQL
 * executor (postgres.js in scripts/db.mts, PGlite in tests), must run with a
 * privileged connection (DATABASE_URL / service role), and is idempotent and
 * non-destructive: rows that already exist (possibly edited by editors) are
 * left as they are, and their blocks/FAQs are not re-added.
 */
import { andamanSeed } from "./andaman";
import { buildSeedStatements } from "./sql";
import type { ContentSeed } from "./types";
import { validateSeed } from "./validate";

export type SqlExec = (query: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;

const ENTITIES = ["authors", "destinations", "pois", "transfers", "guides", "itineraries"] as const;
type Entity = (typeof ENTITIES)[number];

export type SeedReport = Record<Entity, { inserted: number; existing: number }> & { published: number };

export interface SeedOptions {
  /** Publish the seeded drafts. For dev/preview projects only (content has TODO-VERIFY placeholders). */
  publish?: boolean;
}

export const defaultSeed: ContentSeed = andamanSeed;

export async function seedContent(exec: SqlExec, opts: SeedOptions = {}, seed = defaultSeed): Promise<SeedReport> {
  validateSeed(seed);
  const report = {
    ...(Object.fromEntries(ENTITIES.map((e) => [e, { inserted: 0, existing: 0 }])) as Record<
      Entity,
      { inserted: number; existing: number }
    >),
    published: 0,
  };

  for (const statement of buildSeedStatements(seed, opts)) {
    const [result] = await exec(statement);
    const entity = String(result?.entity);
    const n = Number(result?.inserted ?? 0);
    if (entity === "published") {
      report.published += n;
    } else if ((ENTITIES as readonly string[]).includes(entity)) {
      const r = report[entity as Entity];
      if (n > 0) r.inserted += n;
      else r.existing += 1;
    }
  }
  return report;
}
