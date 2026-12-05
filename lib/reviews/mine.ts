import "server-only";

import { getSessionUser } from "@/lib/auth/session";
import { ownerPhotoViews, type EditablePhoto } from "@/lib/media/ugc";
import { getServerSupabase } from "@/lib/supabase/server";
import { reviewTargetInfo } from "./data";
import type { Aspect, ReviewTarget, TravellerType } from "./schema";

/*
 * The signed-in traveller's own reviews, in any status, for the write form
 * and /account/reviews. Read with their own client: row-level security
 * returns only their rows, and column grants keep moderation internals out.
 */

export type UgcStatus = "pending" | "approved" | "rejected" | "removed";

export interface MyReview {
  id: string;
  target: ReviewTarget;
  status: UgcStatus;
  rejectionReason: string | null;
  rating: number;
  aspects: Partial<Record<Aspect, number>>;
  title: string;
  body: string;
  tips: string | null;
  /** "2026-11" */
  visitedMonth: string;
  travellerType: TravellerType;
  verified: boolean;
  helpfulCount: number;
  publishedAt: string | null;
  updatedAt: string;
  photos: EditablePhoto[];
}

export interface MyReviewListItem extends MyReview {
  targetName: string;
  targetUrl: string | null;
}

const COLUMNS = `id, target_type, destination_id, poi_id, status, rejection_reason, rating, rating_value,
  rating_experience, rating_safety, rating_staff, rating_cleanliness, title, body, tips, visited_month,
  traveller_type, verification, helpful_count, published_at, updated_at,
  photos:media_attachments(position, media:media(id, bucket, path, alt_text, caption))`;

interface Row {
  id: string;
  target_type: "destination" | "poi" | "company";
  destination_id: string | null;
  poi_id: string | null;
  status: UgcStatus;
  rejection_reason: string | null;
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
  verification: string;
  helpful_count: number;
  published_at: string | null;
  updated_at: string;
  photos: { position: number; media: { id: string; bucket: string; path: string; alt_text: string; caption: string | null } | null }[];
}

function targetOf(row: Row): ReviewTarget {
  if (row.target_type === "poi" && row.poi_id) return { type: "poi", id: row.poi_id };
  if (row.target_type === "destination" && row.destination_id) return { type: "destination", id: row.destination_id };
  return { type: "company" };
}

async function toMine(supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>, row: Row): Promise<MyReview> {
  const aspects: Partial<Record<Aspect, number>> = {};
  if (row.rating_value) aspects.value = row.rating_value;
  if (row.rating_experience) aspects.experience = row.rating_experience;
  if (row.rating_safety) aspects.safety = row.rating_safety;
  if (row.rating_staff) aspects.staff = row.rating_staff;
  if (row.rating_cleanliness) aspects.cleanliness = row.rating_cleanliness;
  const photos = [...row.photos].sort((a, b) => a.position - b.position).map((p) => p.media);
  return {
    id: row.id,
    target: targetOf(row),
    status: row.status,
    rejectionReason: row.rejection_reason,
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
    updatedAt: row.updated_at,
    photos: await ownerPhotoViews(supabase, photos),
  };
}

/** Your review of one item, if you've written one. */
export async function getMyReviewFor(target: ReviewTarget): Promise<MyReview | null> {
  const [user, supabase] = await Promise.all([getSessionUser(), getServerSupabase()]);
  if (!user || !supabase) return null;
  let query = supabase.from("reviews").select(COLUMNS).eq("user_id", user.id).eq("target_type", target.type);
  if (target.type === "poi") query = query.eq("poi_id", target.id);
  if (target.type === "destination") query = query.eq("destination_id", target.id);
  const { data } = await query.maybeSingle();
  return data ? toMine(supabase, data as unknown as Row) : null;
}

/** All your reviews, newest first. */
export async function getMyReviews(): Promise<MyReviewListItem[]> {
  const [user, supabase] = await Promise.all([getSessionUser(), getServerSupabase()]);
  if (!user || !supabase) return [];
  const { data, error } = await supabase
    .from("reviews")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`my reviews: ${error.message}`);
  return Promise.all(
    (data as unknown as Row[]).map(async (row) => {
      const review = await toMine(supabase, row);
      const info = await reviewTargetInfo(review.target);
      return { ...review, targetName: info?.name ?? "A page that's no longer published", targetUrl: info?.url ?? null };
    }),
  );
}
