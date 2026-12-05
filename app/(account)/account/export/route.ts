import { getSessionUser } from "@/lib/auth/session";
import { localRateLimit } from "@/lib/rate-limit";
import { getServerSupabase } from "@/lib/supabase/server";

/*
 * GET /account/export: everything linked to the signed-in account as a JSON
 * download (spec §10 data rights; DPDP Act right to a summary, GDPR right
 * of access and portability). export_my_data() runs as the user, so it can
 * only ever return their own rows; the account's email and sign-in
 * details come from the session.
 */

export async function GET() {
  const user = await getSessionUser();
  const supabase = await getServerSupabase();
  if (!user || !supabase) return new Response("Please sign in to download your data.", { status: 401 });
  if (!localRateLimit(`export:${user.id}`, 5, 60).allowed) {
    return new Response("Please wait a minute before downloading again.", { status: 429 });
  }

  const [{ data, error }, { data: auth }] = await Promise.all([supabase.rpc("export_my_data"), supabase.auth.getUser()]);
  if (error) {
    console.error("data export failed", error.code, error.message);
    return new Response("We couldn't prepare your data just now. Please try again.", { status: 500 });
  }

  const account = auth.user
    ? {
        id: auth.user.id,
        email: auth.user.email ?? null,
        created_at: auth.user.created_at,
        last_sign_in_at: auth.user.last_sign_in_at ?? null,
        sign_in_methods: auth.user.identities?.map((i) => i.provider) ?? [],
      }
    : { id: user.id, email: user.email };
  const body = JSON.stringify({ account, ...(data as Record<string, unknown>) }, null, 2);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="andaman-chalo-my-data-${date}.json"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
