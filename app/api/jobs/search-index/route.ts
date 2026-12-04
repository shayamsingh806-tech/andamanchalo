import { serverEnv } from "@/lib/env.server";
import { runSearchWorker } from "@/lib/search/worker";
import { hasBearerSecret } from "@/lib/secrets";

/**
 * GET|POST /api/jobs/search-index   Authorization: Bearer <CRON_SECRET>
 *
 * The search indexer: drains embedding_jobs (queued by database triggers
 * when content is published, edited or unpublished), re-embeds pages
 * without vectors for the current model, and deletes expired cache rows.
 * Run by Vercel Cron (vercel.json) as a safety net; content changes also
 * start it straight away (see kickSearchWorker). Without CRON_SECRET the
 * endpoint does not exist.
 */

export const maxDuration = 60;

async function handle(request: Request) {
  const secret = serverEnv.CRON_SECRET;
  if (!secret) return Response.json({ error: "Not found" }, { status: 404 });
  if (!hasBearerSecret(request.headers.get("authorization"), secret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const report = await runSearchWorker(45_000);
  if (!report) {
    return Response.json({ error: "Search indexing needs SUPABASE_SERVICE_ROLE_KEY" }, { status: 503 });
  }
  return Response.json(report, { headers: { "Cache-Control": "no-store" } });
}

export { handle as GET, handle as POST };
