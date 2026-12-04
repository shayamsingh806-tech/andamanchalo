import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ContentIndex } from "@/lib/data/index-types";
import { loadContentIndex } from "@/lib/data/content-index";
import { loadDestinationPage, loadGuidePage, loadItineraryPage, loadPoiPage } from "@/lib/data/pages";
import type { EmbeddingsProvider } from "@/lib/embeddings/types";
import type { Database } from "@/lib/supabase/database.types";
import { chunkText } from "./chunk";
import { buildSearchDocument, isSearchable, type IndexedPage, type SearchDocumentInput } from "./document";
import type { SearchEntity } from "./types";

/*
 * Search indexer: turns published pages into search_documents rows and
 * embeds them into search_chunks.
 *
 *   publish/edit -> DB trigger -> embedding_jobs -> runIndexJobs() (worker)
 *
 * Content is read with the anon client and the uncached loaders, so the index
 * holds exactly what visitors can see, as of now (not a cached copy). Writes
 * use the service-role client. Embedding is a separate step: any document
 * without chunks for the current model gets embedded, so adding an
 * embeddings key (or switching models) backfills everything.
 */

type Client = SupabaseClient<Database>;

export interface IndexerDeps {
  /** Anon client: reads only what visitors can see. */
  reader: Client;
  /** Service-role client: writes the index. */
  writer: Client;
  embeddings: EmbeddingsProvider | null;
}

export type IndexOutcome = "indexed" | "unchanged" | "removed";

/** Load one page with its index entry, or null when it isn't visible. */
export async function loadIndexedPage(
  reader: Client,
  index: ContentIndex,
  type: SearchEntity,
  id: string,
): Promise<IndexedPage | null> {
  switch (type) {
    case "destination": {
      const entry = index.destinations.find((e) => e.id === id);
      const page = entry ? await loadDestinationPage(reader, id) : null;
      return entry && page ? { entry, page } : null;
    }
    case "poi": {
      const entry = index.pois.find((e) => e.id === id);
      const page = entry ? await loadPoiPage(reader, id) : null;
      return entry && page ? { entry, page } : null;
    }
    case "guide": {
      const entry = index.guides.find((e) => e.id === id);
      const page = entry ? await loadGuidePage(reader, id) : null;
      return entry && page ? { entry, page } : null;
    }
    case "itinerary_template": {
      const entry = index.itineraries.find((e) => e.id === id);
      const page = entry ? await loadItineraryPage(reader, id) : null;
      return entry && page ? { entry, page } : null;
    }
    case "story":
      // Story pages arrive with Phase 5 (reviews & stories); until then a
      // story is never in search.
      return null;
  }
}

/** Every searchable page's document (full rebuilds and the --sql script). */
export async function buildAllDocuments(reader: Client, index: ContentIndex): Promise<SearchDocumentInput[]> {
  const refs: Array<[SearchEntity, string]> = [
    ...index.destinations.filter(isSearchable).map((e) => ["destination", e.id] as [SearchEntity, string]),
    ...index.pois.filter(isSearchable).map((e) => ["poi", e.id] as [SearchEntity, string]),
    ...index.guides.filter(isSearchable).map((e) => ["guide", e.id] as [SearchEntity, string]),
    ...index.itineraries.filter(isSearchable).map((e) => ["itinerary_template", e.id] as [SearchEntity, string]),
  ];
  const docs: SearchDocumentInput[] = [];
  for (const [type, id] of refs) {
    const page = await loadIndexedPage(reader, index, type, id);
    const doc = page && buildSearchDocument(page, index);
    if (doc) docs.push(doc);
  }
  return docs;
}

async function removeDocument(writer: Client, type: SearchEntity, id: string): Promise<void> {
  const { error } = await writer.from("search_documents").delete().eq("entity_type", type).eq("entity_id", id);
  if (error) throw new Error(`delete search document: ${error.message}`);
}

/** Write one document if it changed. Changed text drops its old chunks (re-embedded later). */
export async function writeDocument(writer: Client, doc: SearchDocumentInput): Promise<IndexOutcome> {
  const { data: existing, error: readError } = await writer
    .from("search_documents")
    .select("id, content_hash")
    .eq("entity_type", doc.entity_type)
    .eq("entity_id", doc.entity_id)
    .maybeSingle();
  if (readError) throw new Error(`read search document: ${readError.message}`);
  if (existing?.content_hash === doc.content_hash) return "unchanged";

  const { data, error } = await writer
    .from("search_documents")
    .upsert({ ...doc, indexed_at: new Date().toISOString() }, { onConflict: "entity_type,entity_id" })
    .select("id")
    .single();
  if (error) throw new Error(`upsert search document: ${error.message}`);

  const { error: chunkError } = await writer.from("search_chunks").delete().eq("document_id", data.id);
  if (chunkError) throw new Error(`clear chunks: ${chunkError.message}`);

  // Cached AI answers that cited this page may now be wrong.
  const { error: cacheError } = await writer
    .from("search_cache")
    .delete()
    .contains("result_refs", JSON.stringify([{ id: doc.entity_id }]));
  if (cacheError) console.error(`search_cache invalidation: ${cacheError.message}`);
  return "indexed";
}

/** (Re)index one page: write its document, or remove it when it's no longer public/searchable. */
export async function indexEntity(
  deps: IndexerDeps,
  index: ContentIndex,
  type: SearchEntity,
  id: string,
): Promise<IndexOutcome> {
  const page = await loadIndexedPage(deps.reader, index, type, id);
  const doc = page && buildSearchDocument(page, index);
  if (!doc) {
    await removeDocument(deps.writer, type, id);
    return "removed";
  }
  return writeDocument(deps.writer, doc);
}

/** Embed documents that have no chunks for the current model. Returns how many were embedded. */
export async function embedPending(deps: IndexerDeps, deadline: number, batch = 10): Promise<number> {
  const embeddings = deps.embeddings;
  if (!embeddings) return 0;
  let done = 0;
  while (Date.now() < deadline) {
    const { data: docs, error } = await deps.writer.rpc("documents_missing_embeddings", {
      p_model: embeddings.model,
      p_limit: batch,
    });
    if (error) throw new Error(`documents_missing_embeddings: ${error.message}`);
    if (!docs || docs.length === 0) break;
    for (const doc of docs) {
      if (Date.now() >= deadline) break;
      const chunks = chunkText(doc.title, doc.body_text ?? "");
      const vectors = await embeddings.embed(chunks, "document", { signal: AbortSignal.timeout(30_000) });
      const { error: writeError } = await deps.writer.rpc("replace_search_chunks", {
        p_document_id: doc.id,
        p_content_hash: doc.content_hash,
        p_model: embeddings.model,
        p_chunks: chunks.map((content, index) => ({ index, content, embedding: vectors[index]! })),
      });
      if (writeError) throw new Error(`replace_search_chunks: ${writeError.message}`);
      done++;
    }
    if (docs.length < batch) break;
  }
  return done;
}

export interface IndexRunReport {
  jobs: number;
  indexed: number;
  unchanged: number;
  removed: number;
  failed: number;
  embedded: number;
}

/**
 * Drain the embedding_jobs queue, then embed what's missing, within a time
 * budget (the route's maxDuration). Failed jobs retry with backoff
 * (finish_embedding_job).
 */
export async function runIndexJobs(
  deps: IndexerDeps,
  { batch = 25, timeBudgetMs = 45_000 }: { batch?: number; timeBudgetMs?: number } = {},
): Promise<IndexRunReport> {
  const deadline = Date.now() + timeBudgetMs;
  const report: IndexRunReport = { jobs: 0, indexed: 0, unchanged: 0, removed: 0, failed: 0, embedded: 0 };

  const { data: jobs, error } = await deps.writer.rpc("claim_embedding_jobs", { p_batch: batch });
  if (error) throw new Error(`claim_embedding_jobs: ${error.message}`);
  report.jobs = jobs?.length ?? 0;

  if (jobs && jobs.length > 0) {
    const index = await loadContentIndex(deps.reader);
    for (const job of jobs) {
      let failure: string | null = null;
      try {
        if (job.action === "delete") {
          await removeDocument(deps.writer, job.entity_type, job.entity_id);
          report.removed++;
        } else {
          report[await indexEntity(deps, index, job.entity_type, job.entity_id)]++;
        }
      } catch (e) {
        failure = e instanceof Error ? e.message : String(e);
        report.failed++;
      }
      const { error: finishError } = await deps.writer.rpc("finish_embedding_job", {
        p_id: job.id,
        p_error: failure ?? undefined,
      });
      if (finishError) console.error(`finish_embedding_job ${job.id}: ${finishError.message}`);
    }
  }

  report.embedded = await embedPending(deps, deadline);
  return report;
}

/** Rebuild every document and drop ones that are no longer searchable (backfills, repairs). */
export async function reindexAll(deps: IndexerDeps): Promise<IndexRunReport> {
  const report: IndexRunReport = { jobs: 0, indexed: 0, unchanged: 0, removed: 0, failed: 0, embedded: 0 };
  const index = await loadContentIndex(deps.reader);
  const docs = await buildAllDocuments(deps.reader, index);
  for (const doc of docs) report[await writeDocument(deps.writer, doc)]++;

  const keep = new Set(docs.map((d) => `${d.entity_type}:${d.entity_id}`));
  const { data: existing, error } = await deps.writer.from("search_documents").select("entity_type, entity_id");
  if (error) throw new Error(`list search documents: ${error.message}`);
  for (const row of existing ?? []) {
    if (!keep.has(`${row.entity_type}:${row.entity_id}`)) {
      await removeDocument(deps.writer, row.entity_type, row.entity_id);
      report.removed++;
    }
  }
  report.embedded = await embedPending(deps, Date.now() + 10 * 60_000);
  return report;
}
