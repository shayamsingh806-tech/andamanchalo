import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { getContentIndex } from "@/lib/data/content-index";
import { CONTENT_TAG, entityTag } from "@/lib/data/tags";
import { STORY_CARD_COLUMNS, storyCardFromRow, type StoryCardRow, type StoryCardView } from "@/lib/stories/data";
import { getStaticSupabase } from "@/lib/supabase/static";
import { REVIEW_COLUMNS, reviewTargetInfo, toReviewView, type ReviewRow } from "./data";
import type { ReviewView } from "./types";

/*
 * Public traveller profiles (/travellers/[username], spec §9): who they are,
 * their badges, and their published reviews and stories. Cached under the
 * traveller's tag, which every moderation decision on their posts refreshes.
 */

export interface TravellerProfile {
  id: string;
  username: string;
  displayName: string;
  bio: string | null;
  homeCity: string | null;
  memberSince: string;
  updatedAt: string;
  badges: string[];
  reviews: { review: ReviewView; target: { name: string; url: string } | null }[];
  stories: StoryCardView[];
}

/** Fewer published posts than this and the profile isn't worth indexing. */
export const PROFILE_INDEX_MIN_POSTS = 3;

export async function getTravellerProfile(username: string): Promise<TravellerProfile | null> {
  "use cache";
  cacheTag(CONTENT_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase || !/^[A-Za-z0-9_]{3,30}$/.test(username)) return null;
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, username, display_name, bio, home_city, created_at, updated_at, badges:user_badges!user_badges_profile_fkey(badge)")
    .eq("username", username.toLowerCase())
    .maybeSingle();
  if (error) throw new Error(`traveller ${username}: ${error.message}`);
  if (!profile) return null;
  cacheTag(entityTag("traveller", profile.id));

  const [reviews, stories, index] = await Promise.all([
    supabase
      .from("reviews")
      .select(REVIEW_COLUMNS)
      .eq("user_id", profile.id)
      .eq("status", "approved")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(50),
    supabase
      .from("stories")
      .select(STORY_CARD_COLUMNS)
      .eq("user_id", profile.id)
      .eq("status", "approved")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(50),
    getContentIndex(),
  ]);
  if (reviews.error) throw new Error(`traveller reviews: ${reviews.error.message}`);
  if (stories.error) throw new Error(`traveller stories: ${stories.error.message}`);

  return {
    id: profile.id,
    username: profile.username,
    displayName: profile.display_name,
    bio: profile.bio,
    homeCity: profile.home_city,
    memberSince: profile.created_at,
    updatedAt: profile.updated_at,
    badges: (profile.badges ?? []).map((b) => b.badge),
    reviews: await Promise.all(
      (reviews.data as unknown as ReviewRow[]).map(async (row) => {
        const review = toReviewView(row);
        const info = await reviewTargetInfo(review.target);
        return { review, target: info ? { name: info.name, url: info.url } : null };
      }),
    ),
    stories: (stories.data as unknown as StoryCardRow[]).map((r) => storyCardFromRow(r, index)),
  };
}
