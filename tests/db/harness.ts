/**
 * PGlite-based test database that behaves like Supabase for our purposes:
 * same roles, auth.uid() from JWT claims, RLS enforced for anon/authenticated,
 * bypassed for service_role. Every test file gets its own in-memory database.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { vector } from "@electric-sql/pglite-pgvector";
import { seedContent, type SeedOptions } from "../../content/seed";

const root = path.resolve(import.meta.dirname, "../..");
const migrationsDir = path.join(root, "supabase/migrations");

export type Db = PGlite;
export type Tx = Transaction;
export type Role = "anon" | "authenticated" | "service_role";

export function migrationFiles(): string[] {
  return readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/** Create a fresh database with the Supabase shim, all migrations and (optionally) the seed. */
export async function createTestDb(opts: { seed?: boolean; publish?: boolean } = {}): Promise<Db> {
  const db = await PGlite.create({ extensions: { vector, pg_trgm, unaccent, citext } });
  await db.exec(readFileSync(path.join(import.meta.dirname, "supabase-shim.sql"), "utf8"));
  for (const file of migrationFiles()) {
    const sql = readFileSync(path.join(migrationsDir, file), "utf8");
    try {
      await db.exec(sql);
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
    }
  }
  if (opts.seed) await seed(db, { publish: opts.publish });
  return db;
}

/** Apply supabase/seed.sql and the typed content seed (as the superuser). */
export async function seed(db: Db, opts: SeedOptions = {}) {
  await db.exec(readFileSync(path.join(root, "supabase/seed.sql"), "utf8"));
  return seedContent(async (query, params) => (await db.query<Record<string, unknown>>(query, params)).rows, opts);
}

/** First row of a query run as the superuser (test setup only). */
export async function row<T = Record<string, unknown>>(
  db: Db | Tx,
  query: string,
  params: unknown[] = [],
): Promise<T> {
  const { rows } = await db.query<T>(query, params);
  if (!rows[0]) throw new Error(`No row returned: ${query}`);
  return rows[0];
}

/** Insert an auth user (fires the on_auth_user_created trigger). Returns the id. */
export async function createUser(
  db: Db,
  email: string,
  roles: Array<"moderator" | "editor" | "admin"> = [],
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify({ full_name: email.split("@")[0] })],
  );
  const id = rows[0]!.id;
  for (const role of roles) {
    await db.query(`insert into public.user_roles (user_id, role) values ($1, $2)`, [id, role]);
  }
  return id;
}

/**
 * Run `fn` inside a transaction as the given API role, the way PostgREST does:
 * JWT claims in `request.jwt.claims` and `SET LOCAL ROLE`. The transaction is
 * committed when `fn` resolves and rolled back when it throws.
 */
export async function as<T>(
  db: Db,
  who: { role: Role; sub?: string },
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = who.sub ? { sub: who.sub, role: who.role } : { role: who.role };
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    await tx.exec(`set local role ${who.role}`);
    return fn(tx);
  });
}

export const asAnon = <T>(db: Db, fn: (tx: Tx) => Promise<T>) => as(db, { role: "anon" }, fn);
export const asUser = <T>(db: Db, sub: string, fn: (tx: Tx) => Promise<T>) =>
  as(db, { role: "authenticated", sub }, fn);
export const asService = <T>(db: Db, fn: (tx: Tx) => Promise<T>) => as(db, { role: "service_role" }, fn);
