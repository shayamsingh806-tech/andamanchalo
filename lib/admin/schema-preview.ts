import "server-only";

import type { ContentIndex } from "@/lib/data/index-types";
import { mediaUrl } from "@/lib/data/media";
import {
  articleJsonLd,
  faqPageJsonLd,
  touristAttractionJsonLd,
  touristDestinationJsonLd,
  touristTripJsonLd,
} from "@/lib/seo/jsonld";
import type { Supa } from "./content";
import type { EditorData } from "./types";

/*
 * The SEO panel's structured data preview: the main entity and FAQPage the
 * live page publishes, built with the same builders from the saved row.
 * Breadcrumbs, ratings and reviews come from elsewhere on the live page and
 * are left out here.
 */

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const num = (v: unknown) => (typeof v === "number" ? v : null);

export async function schemaPreview(supabase: Supa, data: EditorData, index: ContentIndex): Promise<string | null> {
  const row = data.row;
  const description = text(row.quick_answer) ?? text(row.summary);
  const path = data.path ?? "/";
  const imageUrl = data.hero?.url;
  const label = text(row.display_name) ?? data.name;
  const place = {
    altNames: label !== data.name ? [data.name, ...strings(row.alt_names)] : strings(row.alt_names),
    description,
    path,
    imageUrl,
    lat: num(row.lat),
    lng: num(row.lng),
    sameAs: strings(row.same_as),
  };

  let main: object | null = null;
  switch (data.type) {
    case "region":
    case "place": {
      const parentId = text(row.parent_id);
      const parent = parentId ? index.destinations.find((d) => d.id === parentId) : null;
      main = touristDestinationJsonLd({
        name: label,
        ...place,
        containedIn: parent && parent.kind !== "country" ? { name: parent.name, path: parent.url } : null,
        attractions: index.pois
          .filter((p) => p.destinationId === data.id && p.kind === "attraction")
          .map((p) => ({ name: p.name, path: p.url })),
      });
      break;
    }
    case "attraction":
    case "activity": {
      const where = index.destinations.find((d) => d.id === row.destination_id);
      main = touristAttractionJsonLd({ name: label, ...place, containedIn: where ? { name: where.name, path: where.url } : null });
      break;
    }
    case "guide": {
      const authorId = text(row.author_id);
      const { data: author } = authorId
        ? await supabase
            .from("authors")
            .select("name, slug, is_team, job_title, same_as, photo:media!authors_photo_media_id_fkey(bucket, path)")
            .eq("id", authorId)
            .maybeSingle()
        : { data: null };
      main = articleJsonLd({
        headline: data.name,
        description,
        path,
        imageUrl,
        publishedAt: data.publishedAt,
        modifiedAt: data.updatedAt,
        author: author && {
          name: author.name,
          slug: author.slug,
          isTeam: author.is_team,
          jobTitle: author.job_title,
          photoUrl: author.photo ? mediaUrl(author.photo.bucket, author.photo.path) : null,
          sameAs: author.same_as,
        },
      });
      break;
    }
    case "itinerary": {
      const pois = new Map(index.pois.map((p) => [p.id, p]));
      const stops = data.items.flatMap((i) => {
        const p = i.poi_id ? pois.get(i.poi_id) : null;
        return p ? [{ name: p.name, path: p.url }] : i.custom_title ? [{ name: i.custom_title }] : [];
      });
      main = touristTripJsonLd({ name: data.name, description, path, stops });
      break;
    }
    default:
      main = null;
  }

  const all = [main, faqPageJsonLd(data.faqs)].filter(Boolean);
  return all.length ? JSON.stringify(all.length === 1 ? all[0] : all, null, 2) : null;
}
