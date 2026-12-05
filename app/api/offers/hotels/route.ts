import { getContentIndex } from "@/lib/data/content-index";
import { getProvider } from "@/lib/providers";
import { hotelQuerySchema } from "@/lib/providers/query";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp, privacyHash } from "@/lib/request";

/*
 * GET /api/offers/hotels?place=&checkIn=&checkOut=&adults=&children=&rooms=
 * Live hotel offers from the configured booking provider for one place.
 * Validated, rate limited per visitor, never cached (prices change).
 */

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

export async function GET(request: Request) {
  const provider = getProvider();
  if (!provider.ready) return json({ error: "Price checks aren't available yet." }, 404);

  const parsed = hotelQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Check the dates and travellers." }, 400);

  const limit = await rateLimit(`offers:ip:${privacyHash(await getClientIp())}`, 30, 3600);
  if (!limit.allowed) return json({ error: "Too many price checks. Please try again later." }, 429);

  const place = (await getContentIndex()).destinations.find((d) => d.kind === "place" && d.slug === parsed.data.place);
  if (!place) return json({ error: "Unknown place." }, 404);

  const result = await provider.searchHotels({ ...parsed.data, placeName: place.name });
  if (!result.ok) {
    if (result.reason !== "not_configured") console.error("hotel search failed", provider.name, result.reason, result.message);
    return json({ error: "Prices couldn't be loaded right now." }, 502);
  }
  return json({ provider: provider.label, offers: result.data });
}
