/**
 * Structural invariants that protect us from future migrations quietly
 * weakening security (a new table without RLS, a forgotten REVOKE, ...).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, createTestDb, createUser, row, seed, type Db } from "./harness";

let db: Db;

beforeAll(async () => {
  db = await createTestDb({ seed: true });
});

describe("schema invariants", () => {
  it("every table in public has RLS enabled", async () => {
    const { rows } = await db.query<{ relname: string }>(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`);
    expect(rows).toEqual([]);
  });

  it("anon holds no write privileges on any table or column", async () => {
    const tables = await db.query(`
      select table_name, privilege_type from information_schema.role_table_grants
      where table_schema = 'public' and grantee = 'anon'
        and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')`);
    expect(tables.rows).toEqual([]);
    const columns = await db.query(`
      select table_name, column_name, privilege_type from information_schema.column_privileges
      where table_schema = 'public' and grantee = 'anon' and privilege_type in ('INSERT', 'UPDATE')`);
    expect(columns.rows).toEqual([]);
  });

  it("service-only tables are invisible to API roles", async () => {
    const { rows } = await db.query(`
      select table_name, grantee from information_schema.role_table_grants
      where table_schema = 'public' and grantee in ('anon', 'authenticated')
        and table_name in ('embedding_jobs', 'search_cache', 'rate_limits', 'email_log')`);
    expect(rows).toEqual([]);
  });

  it("every SECURITY DEFINER function pins search_path", async () => {
    const { rows } = await db.query<{ fn: string }>(`
      select n.nspname || '.' || p.proname as fn
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(rows).toEqual([]);
  });

  it("only intended RPCs are callable by anon", async () => {
    const { rows } = await db.query<{ proname: string }>(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')
      order by 1`);
    // The search functions are invoker-rights reads of world-readable tables.
    // get_story_trip only returns trips their owners have shared.
    expect(rows.map((r) => r.proname)).toEqual([
      "get_shared_trip",
      "get_story_trip",
      "resolve_redirect",
      "search_candidates",
      "search_suggest",
    ]);
  });

  // Supabase advisor 0001: an unindexed FK turns every delete of the
  // referenced row (account deletion, lead erasure, photo delete) into a
  // full scan of the referencing table.
  it("every foreign key in public has an index on its columns", async () => {
    const { rows } = await db.query<{ fk: string }>(`
      select c.conrelid::regclass || '.' || c.conname as fk
      from pg_constraint c join pg_class cl on cl.oid = c.conrelid
      where c.contype = 'f' and cl.relnamespace = 'public'::regnamespace
        and not exists (
          select 1 from pg_index i
          where i.indrelid = c.conrelid
            and (string_to_array(i.indkey::text, ' ')::smallint[])[1:cardinality(c.conkey)] = c.conkey)
      order by 1`);
    expect(rows).toEqual([]);
  });

  // Supabase advisor 0006: two permissive policies for the same role and
  // command are both evaluated on every row. Use one policy per command.
  it("no table has two permissive policies for the same role and command", async () => {
    const { rows } = await db.query(`
      with expanded as (
        select p.tablename, r.role, c.cmd, p.policyname
        from pg_policies p
        cross join lateral unnest(p.roles) as r(role)
        cross join lateral unnest(case when p.cmd = 'ALL'
                                       then array['SELECT', 'INSERT', 'UPDATE', 'DELETE']
                                       else array[p.cmd] end) as c(cmd)
        where p.schemaname = 'public' and p.permissive = 'PERMISSIVE'
      )
      select tablename, role, cmd, array_agg(policyname order by policyname) as policies
      from expanded group by 1, 2, 3 having count(*) > 1 order by 1, 2, 3`);
    expect(rows).toEqual([]);
  });

  it("service-role-only RPCs are not callable by signed-in users", async () => {
    for (const fn of ["rate_limit_hit(text, integer, integer)", "claim_embedding_jobs(integer)"]) {
      const r = await row<{ ok: boolean }>(
        db,
        `select has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE') as ok`,
      );
      expect(r.ok, fn).toBe(false);
    }
  });
});

describe("seed", () => {
  it("creates the Andaman destination tree as drafts, with no coordinates", async () => {
    const { rows } = await db.query<{ slug: string; kind: string; status: string; lat: number | null }>(
      `select slug, kind, status, lat from public.destinations order by kind, sort_order, slug`,
    );
    expect(rows.map((r) => r.slug)).toEqual([
      "india",
      "andaman-and-nicobar-islands",
      "port-blair",
      "havelock-island",
      "neil-island",
      "baratang-island",
      "ross-island",
    ]);
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(["draft"]));
    expect(rows.every((r) => r.lat === null)).toBe(true);
  });

  it("is idempotent", async () => {
    const report = await seed(db);
    expect(report.destinations).toEqual({ inserted: 0, existing: 7 });
    expect(report.pois.inserted).toBe(0);
    const tags = await row<{ n: number }>(db, `select count(*)::int as n from public.tags`);
    expect(tags.n).toBe(8);
  });

  it("exposes only public settings to anon", async () => {
    await asAnon(db, async (tx) => {
      const { rows } = await tx.query<{ key: string }>(`select key from public.site_settings order by key`);
      expect(rows.map((r) => r.key)).toEqual(["ai_crawlers", "analytics", "whatsapp"]);
    });
  });
});

describe("storage", () => {
  it("has the three buckets with the right visibility", async () => {
    const { rows } = await db.query(`select id, public from storage.buckets order by id`);
    expect(rows).toEqual([
      { id: "media-public", public: true },
      { id: "ugc-pending", public: false },
      { id: "ugc-public", public: true },
    ]);
  });

  it("lets users upload only into their own ugc-pending folder", async () => {
    const alice = await createUser(db, "alice-storage@test.local");
    const bob = await createUser(db, "bob-storage@test.local");
    const insert = `insert into storage.objects (bucket_id, name, owner) values ($1, $2, auth.uid())`;

    await asUser(db, alice, (tx) => tx.query(insert, ["ugc-pending", `${alice}/photo.jpg`]));
    await expect(asUser(db, alice, (tx) => tx.query(insert, ["ugc-pending", `${bob}/photo.jpg`]))).rejects.toThrow(
      /row-level security/,
    );
    await expect(asUser(db, alice, (tx) => tx.query(insert, ["ugc-pending", `${alice}/x.svg`]))).rejects.toThrow(
      /row-level security/,
    );
    await expect(asUser(db, alice, (tx) => tx.query(insert, ["media-public", "hero.jpg"]))).rejects.toThrow(
      /row-level security/,
    );
    await expect(asUser(db, alice, (tx) => tx.query(insert, ["ugc-public", `${alice}/a.jpg`]))).rejects.toThrow(
      /row-level security/,
    );
    await expect(asAnon(db, (tx) => tx.query(insert, ["ugc-pending", "anon/a.jpg"]))).rejects.toThrow(
      /row-level security/,
    );

    await asUser(db, bob, async (tx) => {
      const { rows } = await tx.query(`select name from storage.objects where bucket_id = 'ugc-pending'`);
      expect(rows).toEqual([]);
    });
  });
});
