import type { Aspect, ReviewTarget, TravellerType } from "./schema";

/** A published review as pages and the list API show it (no moderation internals). */
export interface ReviewView {
  id: string;
  userId: string;
  target: ReviewTarget;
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
  editedAt: string | null;
  author: { username: string; displayName: string; badges: string[] } | null;
  /** Public reply from the Andaman Chalo team. */
  response: { body: string; updatedAt: string } | null;
  photos: PhotoView[];
}

export interface PhotoView {
  id: string;
  url: string;
  alt: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  blurDataUrl: string | null;
}

/** A review photo in a place's gallery, credited to the traveller. */
export interface TravellerPhoto extends PhotoView {
  reviewId: string;
  credit: { username: string; displayName: string } | null;
}

export const BADGE_LABELS: Record<string, string> = {
  top_contributor: "Top contributor",
  verified_traveller: "Verified traveller",
  local_expert: "Local expert",
  early_member: "Early member",
};
