import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { getContentIndex } from "@/lib/data/content-index";
import { mediaUrl } from "@/lib/data/media";
import { CONTENT_TAG, entityTag, REVIEWS_TAG } from "@/lib/data/tags";
import { getStaticSupabase } from "@/lib/supabase/static";
import {
  REVIEWS_PER_PAGE,
  targetKey,
  type Aspect,
  type ReviewQuery,
  type ReviewTarget,
  type TravellerType,
} from "./schema";
import type { ReviewView, TravellerPhoto } from "./types";

/*
 * Approved reviews for public pages, read with the cookie-less client (so
 * row-level security shows only approved reviews) and cached per target.
 * Approving, editing, removing or voting refreshes `ratings:<target>`.
 */

export const REVIEW_COLUMNS = `id, user_id, target_type, destination_id, poi_id, rating, rating_value, rating_experience,
  rating_safety, rating_staff, rating_cleanliness, title, body, tips, visited_month, traveller_type, verification,
  helpful_count, published_at, edited_at,
  author:profiles!reviews_author_fkey(username, display_name, badges:user_badges(badge)),
  response:review_responses(body, updated_at),
  photos:media_attachments(position, media:media(id, bucket, path, alt_text, caption, width, height, blur_data_url, visibility))`;

export interface ReviewRow {
  id: string;
  user_id: string;
  target_type: "destination" | "poi" | "company";
  destination_id: string | null;
  poi_id: string | null;
  rating: number;
  rating_value: number | null;
  rating_experience: number | null;
  rating_safety: number | null;
  rating_staff: number | null;
  rating_cleanliness: number | null;
  title: string;
  body: string;
  tips: string | null;
  visited_month: string;
  traveller_type: TravellerType;
  verification: "none" | "lead_match" | "booking_match" | "manual";
  helpful_count: number;
  published_at: string | null;
  edited_at: string | null;
  author: { username: string; display_name: string; badges: { badge: string }[] } | null;
  response: { body: string; updated_at: string } | null;
  photos: {
    position: number;
    media: {
      id: string;
      bucket: string;
      path: string;
      alt_text: string;
      caption: string | null;
      width: number | null;
      height: number | null;
      blur_data_url: string | null;
      visibility: string;
    } | null;
  }[];
}

export function toReviewView(row: ReviewRow): ReviewView {
  const aspects: Partial<Record<Aspect, number>> = {};
  if (row.rating_value) aspects.value = row.rating_value;
  if (row.rating_experience) aspects.experience = row.rating_experience;
  if (row.rating_safety) aspects.safety = row.rating_safety;
  if (row.rating_staff) aspects.staff = row.rating_staff;
  if (row.rating_cleanliness) aspects.cleanliness = row.rating_cleanliness;
  return {
    id: row.id,
    userId: row.user_id,
    target:
      row.target_type === "company"
        ? { type: "company" }
        : row.target_type === "poi"
          ? { type: "poi", id: row.poi_id! }
          : { type: "destination", id: row.destination_id! },
    rating: row.rating,
    aspects,
    title: row.title,
    body: row.body,
    tips: row.tips,
    visitedMonth: row.visited_month.slice(0, 7),
    travellerType: row.traveller_type,
    verified: row.verification !== "none",
    helpfulCount: row.helpful_count,
    publishedAt: row.published_at,
    editedAt: row.edited_at,
    author: row.author
      ? {
          username: row.author.username,
          displayName: row.author.display_name,
          badges: row.author.badges.map((b) => b.badge),
        }
      : null,
    response: row.response ? { body: row.response.body, updatedAt: row.response.updated_at } : null,
    photos: row.photos
      .filter((p) => p.media && p.media.visibility === "public")
      .sort((a, b) => a.position - b.position)
      .map((p) => ({
        id: p.media!.id,
        url: mediaUrl(p.media!.bucket, p.media!.path),
        alt: p.media!.alt_text,
        caption: p.media!.caption,
        width: p.media!.width,
        height: p.media!.height,
        blurDataUrl: p.media!.blur_data_url,
      })),
  };
}

export interface ReviewPage {
  reviews: ReviewView[];
  total: number;
  page: number;
  pageCount: number;
}

const EMPTY: ReviewPage = { reviews: [], total: 0, page: 1, pageCount: 0 };

/** One page of approved reviews for a target, sorted and filtered. */
export async function getReviewsPage(target: ReviewTarget, query: ReviewQuery): Promise<ReviewPage> {
  "use cache";
  cacheTag(CONTENT_TAG, REVIEWS_TAG, entityTag("ratings", targetKey(target)));
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return EMPTY;

  let q = supabase.from("reviews").select(REVIEW_COLUMNS, { count: "exact" }).eq("status", "approved");
  q =
    target.type === "company"
      ? q.eq("target_type", "company")
      : target.type === "poi"
        ? q.eq("poi_id", target.id)
        : q.eq("destination_id", target.id);
  if (query.travellerType) q = q.eq("traveller_type", query.travellerType);
  if (query.rating) q = q.eq("rating", query.rating);
  switch (query.sort) {
    case "helpful":
      q = q.order("helpful_count", { ascending: false }).order("published_at", { ascending: false });
      break;
    case "highest":
      q = q.order("rating", { ascending: false }).order("published_at", { ascending: false });
      break;
    case "lowest":
      q = q.order("rating", { ascending: true }).order("published_at", { ascending: false });
      break;
    default:
      q = q.order("published_at", { ascending: false, nullsFirst: false });
  }
  const from = (query.page - 1) * REVIEWS_PER_PAGE;
  const { data, error, count } = await q.order("id").range(from, from + REVIEWS_PER_PAGE - 1);
  if (error) {
    // A page past the end is a 416 from PostgREST; anything else is a real failure.
    if (error.code === "PGRST103") return { ...EMPTY, page: query.page };
    throw new Error(`reviews ${targetKey(target)}: ${error.message}`);
  }
  const total = count ?? 0;
  return {
    reviews: (data as unknown as ReviewRow[]).map(toReviewView),
    total,
    page: query.page,
    pageCount: Math.ceil(total / REVIEWS_PER_PAGE),
  };
}

/** The newest approved reviews anywhere on the site (the /reviews hub). */
export async function getLatestReviews(limit = 12): Promise<ReviewView[]> {
  "use cache";
  cacheTag(CONTENT_TAG, REVIEWS_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("reviews")
    .select(REVIEW_COLUMNS)
    .eq("status", "approved")
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) throw new Error(`latest reviews: ${error.message}`);
  return (data as unknown as ReviewRow[]).map(toReviewView);
}

/**
 * Photos from approved reviews of a place or attraction, newest first, each
 * credited to its traveller (the attraction gallery, spec §9).
 */
export async function getTravellerPhotos(target: ReviewTarget, limit = 12): Promise<TravellerPhoto[]> {
  "use cache";
  cacheTag(CONTENT_TAG, entityTag("ratings", targetKey(target)));
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase || target.type === "company") return [];
  const { data, error } = await supabase
    .from("reviews")
    .select(
      `id, published_at, author:profiles!reviews_author_fkey(username, display_name),
       photos:media_attachments!inner(position, media:media!inner(id, bucket, path, alt_text, caption, width, height, blur_data_url, visibility))`,
    )
    .eq("status", "approved")
    .eq(target.type === "poi" ? "poi_id" : "destination_id", target.id)
    .eq("photos.media.visibility", "public")
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) throw new Error(`traveller photos ${targetKey(target)}: ${error.message}`);
  const photos: TravellerPhoto[] = [];
  for (const review of data ?? []) {
    for (const p of [...review.photos].sort((a, b) => a.position - b.position)) {
      if (!p.media) continue;
      photos.push({
        id: p.media.id,
        url: mediaUrl(p.media.bucket, p.media.path),
        alt: p.media.alt_text,
        caption: p.media.caption,
        width: p.media.width,
        height: p.media.height,
        blurDataUrl: p.media.blur_data_url,
        reviewId: review.id,
        credit: review.author ? { username: review.author.username, displayName: review.author.display_name } : null,
      });
    }
  }
  return photos.slice(0, limit);
}

/** Name and page of a review's target, from the content index ("company" is us). */
export async function reviewTargetInfo(target: ReviewTarget): Promise<{ name: string; url: string; kind: "destination" | "attraction" | "activity" | "company" } | null> {
  if (target.type === "company") return { name: "Andaman Chalo", url: "/reviews", kind: "company" };
  const index = await getContentIndex();
  if (target.type === "poi") {
    const poi = index.pois.find((p) => p.id === target.id);
    return poi ? { name: poi.name, url: poi.url, kind: poi.kind } : null;
  }
  const d = index.destinations.find((x) => x.id === target.id);
  return d ? { name: d.name, url: d.url, kind: "destination" } : null;
}
