import "server-only";

import { runAfter } from "@/lib/after";
import { getEmbeddingsProvider } from "@/lib/embeddings/provider";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getStaticSupabase } from "@/lib/supabase/static";
import { purgeExpiredCache } from "./cache";
import { runIndexJobs, type IndexerDeps, type IndexRunReport } from "./indexer";

/** Indexer clients, or null without the service role key (the index can't be written). */
export function indexerDeps(): IndexerDeps | null {
  const reader = getStaticSupabase();
  const writer = getAdminSupabase();
  if (!reader || !writer) return null;
  return { reader, writer, embeddings: getEmbeddingsProvider() };
}

/** One worker pass: drain the queue, embed what's missing, drop expired cache rows. */
export async function runSearchWorker(timeBudgetMs = 45_000): Promise<IndexRunReport | null> {
  const deps = indexerDeps();
  if (!deps) return null;
  const report = await runIndexJobs(deps, { timeBudgetMs });
  await purgeExpiredCache();
  return report;
}

/**
 * Index recent changes after the current response, so a publish shows up in
 * search within seconds instead of at the next scheduled run. Called after
 * content changes (the revalidate endpoint now; the admin panel later).
 */
export function kickSearchWorker(): void {
  if (!indexerDeps()) return;
  runAfter(() => runSearchWorker(20_000));
}
