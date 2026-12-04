/**
 * Loads typed editorial seed data into the database. Works with any SQL
 * executor (postgres.js in scripts/db.ts, PGlite in tests), must run with a
 * privileged connection (DATABASE_URL / service role), and is idempotent and
 * non-destructive: existing rows (possibly edited by editors) are left as is.
 */
import { andamanTree } from "./andaman/destinations";
import type { DestinationSeed } from "./types";

export type SqlExec = (query: string, params?: unknown[]) => Promise<Array<Record<string, unknown>>>;

export interface SeedReport {
  destinations: { inserted: number; existing: number };
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

async function upsertDestination(
  exec: SqlExec,
  node: DestinationSeed,
  parentId: string | null,
  report: SeedReport,
): Promise<void> {
  if (!SLUG.test(node.slug)) throw new Error(`Invalid slug in seed: ${node.slug}`);

  const inserted = await exec(
    `insert into public.destinations (kind, parent_id, slug, name, display_name, alt_names, iso_code, sort_order, status)
     values ($1, $2, $3, $4, $5, $6, $7, $8, 'draft')
     on conflict do nothing
     returning id`,
    [
      node.kind,
      parentId,
      node.slug,
      node.name,
      node.displayName ?? null,
      node.altNames ?? [],
      node.isoCode ?? null,
      node.sortOrder ?? 0,
    ],
  );

  let id = inserted[0]?.id as string | undefined;
  if (id) {
    report.destinations.inserted += 1;
  } else {
    const found = await exec(
      `select id from public.destinations where parent_id is not distinct from $1 and slug = $2`,
      [parentId, node.slug],
    );
    id = found[0]?.id as string | undefined;
    if (!id) throw new Error(`Seed conflict for destination "${node.slug}" (slug taken elsewhere?)`);
    report.destinations.existing += 1;
  }

  for (const child of node.children ?? []) {
    await upsertDestination(exec, child, id, report);
  }
}

export async function seedContent(exec: SqlExec): Promise<SeedReport> {
  const report: SeedReport = { destinations: { inserted: 0, existing: 0 } };
  await upsertDestination(exec, andamanTree, null, report);
  return report;
}
