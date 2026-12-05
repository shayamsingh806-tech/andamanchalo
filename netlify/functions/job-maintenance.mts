/**
 * Netlify Scheduled Function: the Netlify twin of the maintenance entry in
 * vercel.json's crons (privacy retention, see README → "Retention job").
 * Calls /api/jobs/maintenance on the live site with CRON_SECRET. Netlify runs
 * scheduled functions only on the published production deploy.
 */
export default async function handler(): Promise<Response> {
  const site = process.env.URL; // the site's main URL, set by Netlify
  const secret = process.env.CRON_SECRET;
  if (!site || !secret) return new Response("URL or CRON_SECRET not set", { status: 500 });
  const res = await fetch(new URL("/api/jobs/maintenance", site), {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(25_000),
  });
  console.log(`maintenance job: HTTP ${res.status} ${(await res.text()).slice(0, 500)}`);
  return new Response(null, { status: res.ok ? 204 : 502 });
}

// 22:00 UTC = 03:30 IST, as in vercel.json.
export const config = { schedule: "0 22 * * *" };
