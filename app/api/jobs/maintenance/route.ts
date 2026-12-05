import { serverEnv } from "@/lib/env.server";
import { hasBearerSecret } from "@/lib/secrets";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * GET|POST /api/jobs/maintenance   Authorization: Bearer <CRON_SECRET>
 *
 * The daily privacy retention job (Vercel Cron, vercel.json): runs
 * public.run_privacy_maintenance(), which clears 90-day-old IP/browser
 * hashes, day-old rate limits and 13-month-old search records, and
 * anonymises enquiries after the months set in Admin → Settings → Privacy.
 * Returns the row counts. Without CRON_SECRET the endpoint does not exist.
 */

async function handle(request: Request) {
  const secret = serverEnv.CRON_SECRET;
  if (!secret) return Response.json({ error: "Not found" }, { status: 404 });
  if (!hasBearerSecret(request.headers.get("authorization"), secret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = getAdminSupabase();
  if (!admin) return Response.json({ error: "Maintenance needs SUPABASE_SERVICE_ROLE_KEY" }, { status: 503 });

  const { data, error } = await admin.rpc("run_privacy_maintenance");
  if (error) {
    console.error("privacy maintenance failed", error.code, error.message);
    return Response.json({ error: "Maintenance failed" }, { status: 500 });
  }
  console.info("privacy maintenance", JSON.stringify(data));
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}

export { handle as GET, handle as POST };
