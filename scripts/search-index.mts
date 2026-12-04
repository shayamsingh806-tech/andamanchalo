/**
 * Search index maintenance (run with `npm run search:index -- <command>`).
 *
 *   rebuild   rebuild every search document from the published pages and
 *             embed what's missing (needs SUPABASE_SERVICE_ROLE_KEY; embeddings
 *             need EMBEDDINGS_API_KEY or EMBEDDINGS_PROVIDER=mock)
 *   jobs      one worker pass over the embedding_jobs queue (same as the cron)
 *   sql       print one SQL statement that upserts every document (no
 *             embeddings), for a database you can reach only through an SQL
 *             console: paste it into the Supabase SQL editor. Needs only the
 *             public anon key.
 *
 * Pages are read with the anon key, so only published, visible content is
 * indexed, the same text visitors see.
 */
import { existsSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const envFile = path.join(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { loadContentIndex } = await import("../lib/data/content-index");
const { buildAllDocuments, reindexAll } = await import("../lib/search/indexer");
const { indexerDeps, runSearchWorker } = await import("../lib/search/worker");
const { getStaticSupabase } = await import("../lib/supabase/static");
type SearchDocumentInput = import("../lib/search/document").SearchDocumentInput;

/** Column list with SQL types, for jsonb_to_recordset(). */
const COLUMNS: Array<[keyof SearchDocumentInput, string]> = [
  ["entity_type", "public.search_entity"], ["entity_id", "uuid"], ["url", "text"], ["title", "text"],
  ["summary", "text"], ["body_text", "text"], ["kind", "text"], ["category", "text"], ["destination_id", "uuid"],
  ["region_id", "uuid"], ["place_ids", "uuid[]"], ["months", "smallint[]"],
  ["traveller_types", "public.traveller_type[]"], ["budget_min_inr", "integer"], ["budget_max_inr", "integer"],
  ["duration_days", "smallint"], ["duration_minutes", "integer"], ["tags", "text[]"], ["lat", "double precision"],
  ["lng", "double precision"], ["rating_avg", "numeric"], ["image_path", "text"], ["content_hash", "text"],
];

/**
 * One statement: upsert every document (unchanged ones are skipped by
 * content hash) and delete documents for pages that are no longer
 * searchable. The documents travel as one dollar-quoted JSON value.
 */
function documentsSql(docs: SearchDocumentInput[]): string {
  const json = JSON.stringify(docs);
  let tag = "docs";
  while (json.includes("$" + tag + "$")) tag += "_";
  const quote = "$" + tag + "$";
  const cols = COLUMNS.map(([c]) => c).join(", ");
  const updates = COLUMNS.filter(([c]) => c !== "entity_type" && c !== "entity_id")
    .map(([c]) => `${c} = excluded.${c}`)
    .concat("indexed_at = now()")
    .join(", ");
  return [
    "with docs as (",
    `  select * from jsonb_to_recordset(${quote}${json}${quote}::jsonb)`,
    `    as x(${COLUMNS.map(([c, t]) => `${c} ${t}`).join(", ")})`,
    "),",
    "upserted as (",
    `  insert into public.search_documents (${cols})`,
    `  select ${cols} from docs`,
    `  on conflict (entity_type, entity_id) do update set ${updates}`,
    "  where public.search_documents.content_hash is distinct from excluded.content_hash",
    "  returning 1",
    ")",
    "delete from public.search_documents d",
    " where not exists (select 1 from docs where docs.entity_type = d.entity_type and docs.entity_id = d.entity_id);",
  ].join("\n");
}

async function printSql() {
  const reader = getStaticSupabase();
  if (!reader) throw new Error("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are not set.");
  const index = await loadContentIndex(reader);
  const docs = await buildAllDocuments(reader, index);
  process.stdout.write(`-- Search documents for ${docs.length} published pages.\n${documentsSql(docs)}\n`);
}

const command = process.argv[2] ?? "rebuild";
if (command === "sql") {
  await printSql();
} else if (command === "rebuild" || command === "jobs") {
  const deps = indexerDeps();
  if (!deps) {
    console.error("SUPABASE_SERVICE_ROLE_KEY is not set: the index can't be written. Use `sql` instead.");
    process.exit(1);
  }
  if (!deps.embeddings) console.warn("No embeddings provider configured: documents only (keyword search).");
  const report = command === "rebuild" ? await reindexAll(deps) : await runSearchWorker(5 * 60_000);
  console.log(JSON.stringify(report, null, 2));
} else {
  console.error(`Unknown command "${command}". Use rebuild, jobs or sql.`);
  process.exit(1);
}
