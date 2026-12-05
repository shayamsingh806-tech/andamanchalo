import { z } from "zod";
import { siteUrl } from "@/lib/env";
import { getPlannerCatalog } from "@/lib/itinerary/catalog.server";
import { scheduleTrip } from "@/lib/itinerary/engine";
import { renderTripPdf } from "@/lib/itinerary/pdf";
import { tripInputsSchema, tripPlanSchema } from "@/lib/itinerary/schema";
import { localRateLimit } from "@/lib/rate-limit";
import { getClientIp, privacyHash } from "@/lib/request";

/**
 * POST /api/itinerary/pdf  { "inputs": TripInputs, "plan": TripPlan, "url"?: string }
 *
 * Returns the trip as a PDF download. Works for guests too (their plan lives
 * in the browser), so the plan is validated here and every place and route
 * name comes from our catalog, not from the request.
 */

export const maxDuration = 30;

const MAX_BODY_BYTES = 128 * 1024;
const bodySchema = z
  .object({ inputs: tripInputsSchema, plan: tripPlanSchema, url: z.url().max(300).nullable().optional() })
  .strict();

const error = (status: number, message: string) =>
  Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });

/** "6 days in Port Blair" -> "6-days-in-port-blair.pdf" */
const fileName = (title: string) =>
  `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "itinerary"}.pdf`;

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return error(403, "Forbidden");

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return error(413, "Body too large");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return error(400, "Body must be JSON");
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return error(400, "Invalid trip");

  const ipHash = privacyHash(`ip:${await getClientIp()}`);
  if (!localRateLimit(`pdf:${ipHash}`, 10, 60).allowed) return error(429, "Too many requests");

  const { inputs, plan } = parsed.data;
  // Only our own links go in the PDF.
  const url = parsed.data.url?.startsWith(`${siteUrl}/`) ? parsed.data.url : null;
  const catalog = await getPlannerCatalog();
  const pdf = await renderTripPdf({ plan, inputs, catalog, scheduled: scheduleTrip(plan, inputs, catalog), url });

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName(plan.title)}"`,
      "Cache-Control": "no-store",
    },
  });
}
