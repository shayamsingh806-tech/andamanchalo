/**
 * Generates lib/supabase/database.types.ts (the same shape `supabase gen types`
 * produces) by applying every migration to an in-memory PGlite database and
 * introspecting the `public` schema. Works offline, with no linked project.
 *
 *   npm run db:types           write the file
 *   npm run db:types -- --check  exit 1 if the file is out of date (CI / tests)
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createTestDb, type Db } from "../tests/db/harness";

const root = path.resolve(import.meta.dirname, "..");
export const TYPES_FILE = path.join(root, "lib/supabase/database.types.ts");

interface ColumnInfo {
  table: string;
  kind: string;
  column: string;
  typname: string;
  typtype: string;
  is_array: boolean;
  nullable: boolean;
  has_default: boolean;
  is_identity: boolean;
  is_generated: boolean;
}

const NUMBER = new Set(["int2", "int4", "int8", "float4", "float8", "numeric", "oid"]);
const STRING = new Set([
  "text", "varchar", "bpchar", "char", "name", "uuid", "date", "time", "timetz", "timestamp",
  "timestamptz", "interval", "citext", "inet", "cidr", "bytea", "vector",
]);

function tsType(typname: string, typtype: string, enums: Set<string>): string {
  if (typtype === "e" && enums.has(typname)) return `Database["public"]["Enums"]["${typname}"]`;
  if (typname === "bool") return "boolean";
  if (NUMBER.has(typname)) return "number";
  if (STRING.has(typname)) return "string";
  if (typname === "json" || typname === "jsonb") return "Json";
  return "unknown";
}

const key = (name: string) => (/^[a-z_][a-z0-9_]*$/.test(name) ? name : JSON.stringify(name));

async function introspect(db: Db) {
  const enums = await db.query<{ name: string; labels: string[] }>(`
    select t.typname as name, array_agg(e.enumlabel order by e.enumsortorder) as labels
    from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' group by t.typname order by t.typname`);
  const enumNames = new Set(enums.rows.map((e) => e.name));

  // Domains resolve to their base type; arrays to their element type.
  const columns = await db.query<ColumnInfo>(`
    with cols as (
      select c.relname as table, c.relkind::text as kind, a.attname as column, a.attnum,
             coalesce(nullif(t.typbasetype, 0), t.oid) as base_oid,
             not a.attnotnull as nullable, a.atthasdef as has_default,
             a.attidentity <> '' as is_identity, a.attgenerated <> '' as is_generated
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_type t on t.oid = a.atttypid
      where n.nspname = 'public' and c.relkind in ('r', 'p', 'v') and a.attnum > 0 and not a.attisdropped
    )
    select cols.table, cols.kind, cols.column, cols.nullable, cols.has_default, cols.is_identity, cols.is_generated,
           (bt.typcategory = 'A') as is_array,
           coalesce(et.typname, bt.typname) as typname,
           coalesce(et.typtype, bt.typtype)::text as typtype
    from cols
    join pg_type bt on bt.oid = cols.base_oid
    left join pg_type et on et.oid = bt.typelem and bt.typcategory = 'A'
    order by cols.table, cols.attnum`);

  const relationships = await db.query<{
    table: string;
    name: string;
    columns: string[];
    ref_table: string;
    ref_columns: string[];
    one_to_one: boolean;
  }>(`
    select cl.relname as table, con.conname as name,
           array_agg(a.attname order by k.ord) as columns,
           rcl.relname as ref_table,
           array_agg(ra.attname order by k.ord) as ref_columns,
           exists (
             select 1 from pg_index i
             where i.indrelid = con.conrelid and i.indisunique and i.indpred is null
               and (select array_agg(x order by x) from unnest(i.indkey::int2[]) x)
                 = (select array_agg(x order by x) from unnest(con.conkey) x)
           ) as one_to_one
    from pg_constraint con
    join pg_class cl on cl.oid = con.conrelid
    join pg_namespace n on n.oid = cl.relnamespace
    join pg_class rcl on rcl.oid = con.confrelid
    join pg_namespace rn on rn.oid = rcl.relnamespace
    cross join lateral unnest(con.conkey, con.confkey) with ordinality as k(col, refcol, ord)
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.col
    join pg_attribute ra on ra.attrelid = con.confrelid and ra.attnum = k.refcol
    where con.contype = 'f' and n.nspname = 'public' and rn.nspname = 'public'
    group by cl.relname, con.conname, rcl.relname, con.conrelid, con.conkey
    order by cl.relname, con.conname`);

  const functions = await db.query<{
    name: string;
    arg_names: string[] | null;
    arg_types: Array<{ typname: string; typtype: string; is_array: boolean }>;
    arg_modes: string[] | null;
    n_defaults: number;
    ret_typname: string;
    ret_typtype: string;
    ret_is_array: boolean;
    ret_table: string | null;
    returns_set: boolean;
  }>(`
    select p.proname as name, p.proargnames as arg_names, p.proargmodes::text[] as arg_modes,
           p.pronargdefaults::int as n_defaults, p.proretset as returns_set,
           (select coalesce(json_agg(json_build_object(
                     'typname', coalesce(et.typname, t.typname), 'typtype', coalesce(et.typtype, t.typtype)::text,
                     'is_array', t.typcategory = 'A') order by o.ord), '[]'::json)
              from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) with ordinality o(typ, ord)
              join pg_type t on t.oid = o.typ
              left join pg_type et on et.oid = t.typelem and t.typcategory = 'A') as arg_types,
           coalesce(ret_et.typname, rt.typname) as ret_typname,
           coalesce(ret_et.typtype, rt.typtype)::text as ret_typtype,
           rt.typcategory = 'A' as ret_is_array,
           (select c.relname from pg_class c where c.oid = rt.typrelid and c.relkind in ('r', 'p', 'v')) as ret_table
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_type rt on rt.oid = p.prorettype
    left join pg_type ret_et on ret_et.oid = rt.typelem and rt.typcategory = 'A'
    where n.nspname = 'public' and p.prokind = 'f' and rt.typname <> 'trigger'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
    order by p.proname`);

  return { enums: enums.rows, enumNames, columns: columns.rows, relationships: relationships.rows, functions: functions.rows };
}

function render(data: Awaited<ReturnType<typeof introspect>>): string {
  const { enums, enumNames, columns, relationships, functions } = data;
  const byTable = new Map<string, ColumnInfo[]>();
  for (const col of columns) {
    if (!byTable.has(col.table)) byTable.set(col.table, []);
    byTable.get(col.table)!.push(col);
  }

  const colType = (c: { typname: string; typtype: string; is_array: boolean }) =>
    tsType(c.typname, c.typtype, enumNames) + (c.is_array ? "[]" : "");

  const tableBlock = (name: string, cols: ColumnInfo[], isView: boolean) => {
    const row = cols.map((c) => `          ${key(c.column)}: ${colType(c)}${c.nullable ? " | null" : ""}`);
    const insert = cols.map((c) => {
      if (c.is_generated) return `          ${key(c.column)}?: never`;
      const optional = c.nullable || c.has_default || c.is_identity;
      return `          ${key(c.column)}${optional ? "?" : ""}: ${colType(c)}${c.nullable ? " | null" : ""}`;
    });
    const update = cols.map((c) =>
      c.is_generated
        ? `          ${key(c.column)}?: never`
        : `          ${key(c.column)}?: ${colType(c)}${c.nullable ? " | null" : ""}`,
    );
    const rels = relationships
      .filter((r) => r.table === name)
      .map(
        (r) => `          {
            foreignKeyName: ${JSON.stringify(r.name)}
            columns: ${JSON.stringify(r.columns)}
            isOneToOne: ${r.one_to_one}
            referencedRelation: ${JSON.stringify(r.ref_table)}
            referencedColumns: ${JSON.stringify(r.ref_columns)}
          },`,
      );
    const parts = [`        Row: {\n${row.join("\n")}\n        }`];
    if (!isView) {
      parts.push(`        Insert: {\n${insert.join("\n")}\n        }`);
      parts.push(`        Update: {\n${update.join("\n")}\n        }`);
    }
    parts.push(rels.length ? `        Relationships: [\n${rels.join("\n")}\n        ]` : `        Relationships: []`);
    return `      ${key(name)}: {\n${parts.join("\n")}\n      }`;
  };

  const tables = [...byTable].filter(([, cols]) => cols[0]!.kind !== "v");
  const views = [...byTable].filter(([, cols]) => cols[0]!.kind === "v");

  const fnBlock = (f: (typeof functions)[number]) => {
    const modes = f.arg_modes ?? f.arg_types.map(() => "i");
    const names = f.arg_names ?? [];
    const inputs: string[] = [];
    const outputs: string[] = [];
    const inputIdx = modes.map((m, i) => (m === "i" || m === "b" || m === "v" ? i : -1)).filter((i) => i >= 0);
    const firstDefault = inputIdx.length - f.n_defaults;
    modes.forEach((mode, i) => {
      const t = colType(f.arg_types[i]!);
      const name = names[i] ?? `arg${i}`;
      if (mode === "t" || mode === "o") outputs.push(`${key(name)}: ${t}`);
      else inputs.push(`${key(name)}${inputIdx.indexOf(i) >= firstDefault ? "?" : ""}: ${t}`);
    });
    let returns: string;
    if (outputs.length) returns = `{\n          ${outputs.join("\n          ")}\n        }[]`;
    else if (f.ret_table) returns = `Database["public"]["Tables"]["${f.ret_table}"]["Row"]${f.returns_set ? "[]" : ""}`;
    else if (f.ret_typname === "void") returns = "undefined";
    else returns = colType({ typname: f.ret_typname, typtype: f.ret_typtype, is_array: f.ret_is_array }) + (f.returns_set ? "[]" : "");
    const args = inputs.length ? `{\n          ${inputs.join("\n          ")}\n        }` : "never";
    return `      ${key(f.name)}: {\n        Args: ${args}\n        Returns: ${returns}\n      }`;
  };

  const enumLines = enums.map((e) => `      ${key(e.name)}: ${e.labels.map((l) => JSON.stringify(l)).join(" | ")}`);
  const enumConsts = enums.map((e) => `      ${key(e.name)}: ${JSON.stringify(e.labels)},`);

  return `// GENERATED by scripts/gen-db-types.mts from supabase/migrations. Do not edit by hand.
// Regenerate with \`npm run db:types\` after changing a migration.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
${tables.map(([name, cols]) => tableBlock(name, cols, false)).join("\n")}
    }
    Views: ${views.length ? `{\n${views.map(([name, cols]) => tableBlock(name, cols, true)).join("\n")}\n    }` : "{\n      [_ in never]: never\n    }"}
    Functions: {
${functions.map(fnBlock).join("\n")}
    }
    Enums: {
${enumLines.join("\n")}
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]

export const Constants = {
  public: {
    Enums: {
${enumConsts.join("\n")}
    },
  },
} as const
`;
}

export async function generateTypes(): Promise<string> {
  const db = await createTestDb();
  try {
    return render(await introspect(db));
  } finally {
    await db.close();
  }
}

// CLI entry (skipped when imported by tests).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = await generateTypes();
  if (process.argv.includes("--check")) {
    const current = readFileSync(TYPES_FILE, "utf8");
    if (current !== output) {
      console.error("lib/supabase/database.types.ts is out of date. Run `npm run db:types`.");
      process.exit(1);
    }
    console.log("Database types are up to date.");
  } else {
    writeFileSync(TYPES_FILE, output);
    console.log(`Wrote ${path.relative(root, TYPES_FILE)}`);
  }
}
