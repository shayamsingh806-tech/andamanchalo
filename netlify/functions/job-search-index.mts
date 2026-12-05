/**
 * Netlify Scheduled Function: the Netlify twin of the search-index entry in
 * vercel.json's crons. Calls /api/jobs/search-index on the live site with
 * CRON_SECRET. Netlify runs scheduled functions only on the published
 * production deploy. Set CRON_SECRET in Site configuration → Environment
 * variables (scope: Functions and Builds).
 */
export default async function handler(): Promise<Response> {
  const site = process.env.URL; // the site's main URL, set by Netlify
  const secret = process.env.CRON_SECRET;
  if (!site || !secret) return new Response("URL or CRON_SECRET not set", { status: 500 });
  const res = await fetch(new URL("/api/jobs/search-index", site), {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(25_000),
  });
  console.log(`search-index job: HTTP ${res.status} ${(await res.text()).slice(0, 500)}`);
  return new Response(null, { status: res.ok ? 204 : 502 });
}

// 21:30 UTC = 03:00 IST, as in vercel.json.
export const config = { schedule: "30 21 * * *" };
