import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import type { Database } from "@/lib/supabase/database.types";
import { routes } from "@/lib/routes";
import { mediaUrl } from "./media";
import { getStaticSupabase } from "@/lib/supabase/static";
import { CONTENT_INDEX_TAG, CONTENT_TAG } from "./tags";
import {
  emptyIndex,
  type ContentIndex,
  type IndexAuthor,
  type IndexDestination,
  type IndexGuide,
  type IndexImage,
  type IndexItinerary,
  type IndexPoi,
} from "./index-types";

/** Latest timestamp of a page and its child rows. */
function latest(...values: Array<string | null | undefined | Array<{ updated_at: string }>>): string {
  let max = "";
  for (const v of values) {
    if (!v) continue;
    if (Array.isArray(v)) {
      for (const r of v) if (r.updated_at > max) max = r.updated_at;
    } else if (v > max) {
      max = v;
    }
  }
  return max;
}

const image = (m: { bucket: string; path: string; alt_text: string } | null): IndexImage | null =>
  m && m.bucket !== "ugc-pending" ? { url: mediaUrl(m.bucket, m.path), alt: m.alt_text } : null;

const tagSlugs = (rows: Array<{ tags: { slug: string } | null }> | null) =>
  (rows ?? []).flatMap((r) => (r.tags ? [r.tags.slug] : []));

function fail(what: string, error: { message: string }): never {
  // Fail the build/revalidation loudly rather than publishing an empty sitemap.
  throw new Error(`Content index: could not load ${what}: ${error.message}`);
}

/**
 * Every published page, cached for days and invalidated on publish
 * (tag "content-index"). RLS limits the anon client to published rows, and
 * entries whose parent is not visible are dropped (no orphan URLs).
 */
export async function getContentIndex(): Promise<ContentIndex> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  return loadContentIndex(getStaticSupabase());
}

/** Uncached build of the same index, for the search indexer (fresh after a publish). */
export async function loadContentIndex(supabase: SupabaseClient<Database> | null): Promise<ContentIndex> {
  if (!supabase) return emptyIndex();

  const [dest, poi, guide, itin, author, ratings] = await Promise.all([
    supabase
      .from("destinations")
      .select(
        "id, kind, slug, name, display_name, parent_id, summary, sort_order, lat, lng, noindex, updated_at, content_updated_at, destination_tags(tags(slug)), content_blocks(updated_at), faqs(updated_at), hero:media!destinations_hero_media_id_fkey(bucket, path, alt_text), og:media!destinations_og_media_id_fkey(bucket, path, alt_text)",
      ),
    supabase
      .from("pois")
      .select(
        "id, kind, category, slug, name, display_name, destination_id, summary, lat, lng, noindex, duration_min_minutes, duration_max_minutes, price_min_inr, price_max_inr, updated_at, content_updated_at, poi_tags(tags(slug)), content_blocks(updated_at), faqs(updated_at), hero:media!pois_hero_media_id_fkey(bucket, path, alt_text), og:media!pois_og_media_id_fkey(bucket, path, alt_text)",
      ),
    supabase
      .from("guides")
      .select(
        "id, slug, title, category, summary, primary_destination_id, noindex, updated_at, content_updated_at, guide_tags(tags(slug)), guide_destinations(destination_id), content_blocks(updated_at), faqs(updated_at), hero:media!guides_hero_media_id_fkey(bucket, path, alt_text), og:media!guides_og_media_id_fkey(bucket, path, alt_text)",
      ),
    supabase
      .from("itinerary_templates")
      .select(
        "id, slug, title, days, region_id, summary, noindex, updated_at, content_updated_at, itinerary_template_tags(tags(slug)), itinerary_template_items(pois(destination_id), transfer_routes(from_destination_id, to_destination_id)), content_blocks(updated_at), faqs(updated_at), hero:media!itinerary_templates_hero_media_id_fkey(bucket, path, alt_text), og:media!itinerary_templates_og_media_id_fkey(bucket, path, alt_text)",
      ),
    supabase.from("authors").select("id, slug, name, updated_at").eq("is_active", true),
    supabase.from("rating_aggregates").select("target_key, review_count, rating_avg").gt("review_count", 0),
  ]);
  if (dest.error) fail("destinations", dest.error);
  if (poi.error) fail("pois", poi.error);
  if (guide.error) fail("guides", guide.error);
  if (itin.error) fail("itineraries", itin.error);
  if (author.error) fail("authors", author.error);
  if (ratings.error) fail("ratings", ratings.error);
  const ratingOf = new Map(
    ratings.data.map((r) => [r.target_key, { count: r.review_count, average: r.rating_avg }]),
  );

  // Destination paths from the visible tree.
  const byId = new Map(dest.data.map((d) => [d.id, d]));
  const pathOf = (id: string): string[] | null => {
    const path: string[] = [];
    let node = byId.get(id);
    for (let depth = 0; node && depth < 5; depth++) {
      path.unshift(node.slug);
      if (!node.parent_id) return path;
      node = byId.get(node.parent_id);
    }
    return null; // a hidden (unpublished) ancestor
  };

  const destinations: IndexDestination[] = dest.data.flatMap((d) => {
    const path = pathOf(d.id);
    if (!path) return [];
    return [
      {
        type: "destination" as const,
        id: d.id,
        kind: d.kind,
        slug: d.slug,
        name: d.name,
        label: d.display_name ?? d.name,
        parentId: d.parent_id,
        path,
        url: d.kind === "country" ? routes.destinations : routes.destination(path),
        summary: d.summary,
        sortOrder: d.sort_order,
        lat: d.lat,
        lng: d.lng,
        noindex: d.noindex,
        rating: ratingOf.get(`destination:${d.id}`) ?? null,
        image: image(d.hero),
        shareImage: image(d.og) ?? image(d.hero),
        tags: tagSlugs(d.destination_tags),
        lastModified: latest(d.updated_at, d.content_updated_at, d.content_blocks, d.faqs),
      },
    ];
  });
  const places = new Map(destinations.filter((d) => d.kind === "place").map((d) => [d.id, d]));
  const visibleDestinations = new Set(destinations.map((d) => d.id));

  const pois: IndexPoi[] = poi.data.flatMap((p) => {
    const place = places.get(p.destination_id);
    if (!place) return [];
    return [
      {
        type: "poi" as const,
        id: p.id,
        kind: p.kind,
        category: p.category,
        slug: p.slug,
        name: p.name,
        label: p.display_name ?? p.name,
        destinationId: p.destination_id,
        placeSlug: place.slug,
        url: p.kind === "attraction" ? routes.attraction(p.slug) : routes.activity(place.slug, p.slug),
        summary: p.summary,
        lat: p.lat,
        lng: p.lng,
        noindex: p.noindex,
        durationMin: p.duration_min_minutes,
        durationMax: p.duration_max_minutes,
        priceMin: p.price_min_inr,
        priceMax: p.price_max_inr,
        rating: ratingOf.get(`poi:${p.id}`) ?? null,
        image: image(p.hero),
        shareImage: image(p.og) ?? image(p.hero),
        tags: tagSlugs(p.poi_tags),
        lastModified: latest(p.updated_at, p.content_updated_at, p.content_blocks, p.faqs),
      },
    ];
  });

  const guides: IndexGuide[] = guide.data.map((g) => ({
    type: "guide" as const,
    id: g.id,
    slug: g.slug,
    title: g.title,
    category: g.category,
    url: routes.guide(g.slug),
    summary: g.summary,
    primaryDestinationId: g.primary_destination_id,
    destinationIds: g.guide_destinations.map((x) => x.destination_id).filter((id) => visibleDestinations.has(id)),
    noindex: g.noindex,
    image: image(g.hero),
        shareImage: image(g.og) ?? image(g.hero),
    tags: tagSlugs(g.guide_tags),
    lastModified: latest(g.updated_at, g.content_updated_at, g.content_blocks, g.faqs),
  }));

  const itineraries: IndexItinerary[] = itin.data.flatMap((t) => {
    if (!visibleDestinations.has(t.region_id)) return [];
    const placeIds = new Set<string>();
    for (const item of t.itinerary_template_items) {
      if (item.pois) placeIds.add(item.pois.destination_id);
      if (item.transfer_routes) {
        placeIds.add(item.transfer_routes.from_destination_id);
        placeIds.add(item.transfer_routes.to_destination_id);
      }
    }
    return [
      {
        type: "itinerary" as const,
        id: t.id,
        slug: t.slug,
        title: t.title,
        days: t.days,
        regionId: t.region_id,
        placeIds: [...placeIds].filter((id) => places.has(id)),
        url: routes.itinerary(t.slug),
        summary: t.summary,
        noindex: t.noindex,
        image: image(t.hero),
        shareImage: image(t.og) ?? image(t.hero),
        tags: tagSlugs(t.itinerary_template_tags),
        lastModified: latest(t.updated_at, t.content_updated_at, t.content_blocks, t.faqs),
      },
    ];
  });

  const authors: IndexAuthor[] = author.data.map((a) => ({
    type: "author" as const,
    id: a.id,
    slug: a.slug,
    name: a.name,
    url: routes.author(a.slug),
    lastModified: a.updated_at,
  }));

  const byOrder = (a: IndexDestination, b: IndexDestination) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
  return {
    destinations: destinations.sort(byOrder),
    pois: pois.sort((a, b) => a.name.localeCompare(b.name)),
    guides: guides.sort((a, b) => a.title.localeCompare(b.title)),
    itineraries: itineraries.sort((a, b) => a.days - b.days || a.title.localeCompare(b.title)),
    authors,
  };
}
