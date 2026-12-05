import "server-only";

import { getContentIndex } from "@/lib/data/content-index";
import { parseRichDoc, type RichDoc } from "@/lib/content/rich-text";
import { ownerPhotoViews, type EditablePhoto } from "@/lib/media/ugc";
import { reviewTargetInfo } from "@/lib/reviews/data";
import type { UgcStatus } from "@/lib/reviews/mine";
import { SCREEN_FLAGS, type ScreenFlag, type StoredScreen } from "@/lib/reviews/screen-rules";
import type { Aspect, ReviewTarget, TravellerType } from "@/lib/reviews/schema";
import { getServerSupabase } from "@/lib/supabase/server";
import type { UgcKind } from "./effects";

/*
 * The moderation queue (/admin/moderation), read with the moderator's own
 * client: row-level security lets moderators see every review and story,
 * and the private photo bucket. Moderation internals (screen results, IP
 * clusters, author history) come from ugc_moderation_info(), which checks
 * the role again.
 */

type Client = NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>;

export interface ScreenSummary {
  flags: ScreenFlag[];
  risk: number | null;
  ai: "ok" | "skipped" | "timeout" | "refused" | "error" | "not run";
  /** What the rules matched (links, numbers…) and the AI's reasons. */
  notes: string[];
  /** Other accounts seen on the same network (hashed IP) in the last 90 days. */
  ipAccounts: number;
  authorApproved: number;
  authorRejected: number;
  verificationNote: string | null;
}

export interface SimilarPost {
  id: string;
  similarity: number;
  sameAuthor: boolean;
  status: UgcStatus;
}

interface QueueBase {
  id: string;
  userId: string;
  status: UgcStatus;
  title: string;
  rejectionReason: string | null;
  reportCount: number;
  author: { username: string; displayName: string } | null;
  photos: EditablePhoto[];
  createdAt: string;
  editedAt: string | null;
  screen: ScreenSummary;
  similar: SimilarPost[];
}

export interface ReviewQueueItem extends QueueBase {
  kind: "review";
  target: ReviewTarget;
  targetName: string;
  targetUrl: string | null;
  rating: number;
  aspects: Partial<Record<Aspect, number>>;
  body: string;
  tips: string | null;
  visitedMonth: string;
  travellerType: TravellerType;
  verification: "none" | "lead_match" | "booking_match" | "manual";
  response: string | null;
}

export interface StoryQueueItem extends QueueBase {
  kind: "story";
  slug: string;
  excerpt: string | null;
  body: RichDoc | null;
  cover: EditablePhoto | null;
  places: string[];
  tripStart: string | null;
  tripEnd: string | null;
  hasTrip: boolean;
}

export interface ReportQueueItem {
  id: string;
  reason: string;
  details: string | null;
  status: "open" | "actioned" | "dismissed";
  createdAt: string;
  resolutionNote: string | null;
  content:
    | { kind: "review"; id: string; title: string; status: UgcStatus; body: string; targetName: string }
    | { kind: "story"; id: string; title: string; status: UgcStatus; slug: string }
    | null;
}

export const QUEUE_LIMIT = 30;

type MediaRow = { id: string; bucket: string; path: string; alt_text: string; caption: string | null };

async function screens(supabase: Client, kind: UgcKind, ids: string[]): Promise<Map<string, ScreenSummary>> {
  const out = new Map<string, ScreenSummary>();
  if (!ids.length) return out;
  const { data, error } = await supabase.rpc("ugc_moderation_info", { p_kind: kind, p_ids: ids });
  if (error) throw new Error(`moderation info: ${error.message}`);
  for (const row of data ?? []) {
    const stored = (row.ai_screen ?? null) as StoredScreen | null;
    const notes = [
      ...(stored?.rules?.matches ?? []).map((m) => `Matched: ${m}`),
      ...(stored?.ai?.status === "ok" ? stored.ai.verdict.reasons : []),
    ];
    out.set(row.id, {
      flags: (row.ai_flags ?? []).filter((f): f is ScreenFlag => (SCREEN_FLAGS as readonly string[]).includes(f)),
      risk: row.ai_risk == null ? null : Number(row.ai_risk),
      ai: stored?.ai?.status ?? "not run",
      notes,
      ipAccounts: row.ip_accounts ?? 0,
      authorApproved: row.author_approved ?? 0,
      authorRejected: row.author_rejected ?? 0,
      verificationNote: row.verification_note,
    });
  }
  return out;
}

async function similarTo(supabase: Client, kind: UgcKind, id: string): Promise<SimilarPost[]> {
  const { data } = await supabase.rpc("similar_ugc", { p_kind: kind, p_id: id, p_threshold: 0.6, p_limit: 3 });
  return (data ?? []).map((s) => ({ id: s.id, similarity: Number(s.similarity), sameAuthor: s.same_author, status: s.status }));
}

const EMPTY_SCREEN: ScreenSummary = {
  flags: [],
  risk: null,
  ai: "not run",
  notes: [],
  ipAccounts: 0,
  authorApproved: 0,
  authorRejected: 0,
  verificationNote: null,
};

const REVIEW_COLUMNS = `id, user_id, status, rejection_reason, report_count, target_type, destination_id, poi_id, rating,
  rating_value, rating_experience, rating_safety, rating_staff, rating_cleanliness, title, body, tips, visited_month,
  traveller_type, verification, created_at, edited_at,
  author:profiles!reviews_author_fkey(username, display_name),
  response:review_responses(body),
  photos:media_attachments(position, media:media(id, bucket, path, alt_text, caption))`;

export async function getReviewQueue(supabase: Client, status: UgcStatus, reportedOnly = false): Promise<ReviewQueueItem[]> {
  let query = supabase.from("reviews").select(REVIEW_COLUMNS).eq("status", status);
  if (reportedOnly) query = query.gt("report_count", 0);
  const { data, error } = await query.order(status === "pending" ? "created_at" : "updated_at", { ascending: status === "pending" }).limit(QUEUE_LIMIT);
  if (error) throw new Error(`review queue: ${error.message}`);
  type Row = {
    id: string;
    user_id: string;
    status: UgcStatus;
    rejection_reason: string | null;
    report_count: number;
    target_type: "poi" | "destination" | "company";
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
    verification: ReviewQueueItem["verification"];
    created_at: string;
    edited_at: string | null;
    author: { username: string; display_name: string } | null;
    response: { body: string } | null;
    photos: { position: number; media: MediaRow | null }[];
  };
  const rows = (data ?? []) as unknown as Row[];
  const [info, similar] = await Promise.all([
    screens(supabase, "review", rows.map((r) => r.id)),
    Promise.all(rows.map((r) => (status === "pending" ? similarTo(supabase, "review", r.id) : Promise.resolve([])))),
  ]);

  return Promise.all(
    rows.map(async (r, i): Promise<ReviewQueueItem> => {
      const target: ReviewTarget =
        r.target_type === "poi" && r.poi_id
          ? { type: "poi", id: r.poi_id }
          : r.target_type === "destination" && r.destination_id
            ? { type: "destination", id: r.destination_id }
            : { type: "company" };
      const targetInfo = await reviewTargetInfo(target);
      const aspects: Partial<Record<Aspect, number>> = {};
      if (r.rating_value) aspects.value = r.rating_value;
      if (r.rating_experience) aspects.experience = r.rating_experience;
      if (r.rating_safety) aspects.safety = r.rating_safety;
      if (r.rating_staff) aspects.staff = r.rating_staff;
      if (r.rating_cleanliness) aspects.cleanliness = r.rating_cleanliness;
      return {
        kind: "review",
        id: r.id,
        userId: r.user_id,
        status: r.status,
        title: r.title,
        rejectionReason: r.rejection_reason,
        reportCount: r.report_count,
        author: r.author ? { username: r.author.username, displayName: r.author.display_name } : null,
        photos: await ownerPhotoViews(supabase, [...r.photos].sort((a, b) => a.position - b.position).map((p) => p.media)),
        createdAt: r.created_at,
        editedAt: r.edited_at,
        screen: info.get(r.id) ?? EMPTY_SCREEN,
        similar: similar[i] ?? [],
        target,
        targetName: targetInfo?.name ?? "Unpublished page",
        targetUrl: targetInfo?.url ?? null,
        rating: r.rating,
        aspects,
        body: r.body,
        tips: r.tips,
        visitedMonth: r.visited_month.slice(0, 7),
        travellerType: r.traveller_type,
        verification: r.verification,
        response: r.response?.body ?? null,
      };
    }),
  );
}

const STORY_COLUMNS = `id, user_id, slug, status, rejection_reason, report_count, title, excerpt, body, trip_start, trip_end,
  trip_id, created_at, edited_at,
  author:profiles!stories_author_fkey(username, display_name),
  cover:media!stories_cover_media_id_fkey(id, bucket, path, alt_text, caption),
  photos:media_attachments(position, role, media:media(id, bucket, path, alt_text, caption)),
  places:story_destinations(destination_id),
  pois:story_pois(poi_id)`;

export async function getStoryQueue(supabase: Client, status: UgcStatus, reportedOnly = false): Promise<StoryQueueItem[]> {
  let query = supabase.from("stories").select(STORY_COLUMNS).eq("status", status);
  if (reportedOnly) query = query.gt("report_count", 0);
  const { data, error } = await query.order(status === "pending" ? "created_at" : "updated_at", { ascending: status === "pending" }).limit(QUEUE_LIMIT);
  if (error) throw new Error(`story queue: ${error.message}`);
  type Row = {
    id: string;
    user_id: string;
    slug: string;
    status: UgcStatus;
    rejection_reason: string | null;
    report_count: number;
    title: string;
    excerpt: string | null;
    body: unknown;
    trip_start: string | null;
    trip_end: string | null;
    trip_id: string | null;
    created_at: string;
    edited_at: string | null;
    author: { username: string; display_name: string } | null;
    cover: MediaRow | null;
    photos: { position: number; role: string; media: MediaRow | null }[];
    places: { destination_id: string }[];
    pois: { poi_id: string }[];
  };
  const rows = (data ?? []) as unknown as Row[];
  const [info, similar, index] = await Promise.all([
    screens(supabase, "story", rows.map((r) => r.id)),
    Promise.all(rows.map((r) => (status === "pending" ? similarTo(supabase, "story", r.id) : Promise.resolve([])))),
    getContentIndex(),
  ]);
  const name = (id: string) => index.destinations.find((d) => d.id === id)?.name ?? index.pois.find((p) => p.id === id)?.name;

  return Promise.all(
    rows.map(async (r, i): Promise<StoryQueueItem> => {
      const gallery = r.photos.filter((p) => p.role === "gallery").sort((a, b) => a.position - b.position);
      const [cover, photos] = await Promise.all([
        ownerPhotoViews(supabase, [r.cover]),
        ownerPhotoViews(supabase, gallery.map((p) => p.media)),
      ]);
      return {
        kind: "story",
        id: r.id,
        userId: r.user_id,
        status: r.status,
        title: r.title,
        rejectionReason: r.rejection_reason,
        reportCount: r.report_count,
        author: r.author ? { username: r.author.username, displayName: r.author.display_name } : null,
        photos,
        createdAt: r.created_at,
        editedAt: r.edited_at,
        screen: info.get(r.id) ?? EMPTY_SCREEN,
        similar: similar[i] ?? [],
        slug: r.slug,
        excerpt: r.excerpt,
        body: parseRichDoc(r.body),
        cover: cover[0] ?? null,
        places: [...r.places.map((p) => p.destination_id), ...r.pois.map((p) => p.poi_id)].flatMap((id) => name(id) ?? []),
        tripStart: r.trip_start,
        tripEnd: r.trip_end,
        hasTrip: Boolean(r.trip_id),
      };
    }),
  );
}

export async function getReportQueue(supabase: Client, status: "open" | "actioned" | "dismissed"): Promise<ReportQueueItem[]> {
  const { data, error } = await supabase
    .from("content_reports")
    .select(
      `id, reason, details, status, created_at, resolution_note,
       review:reviews(id, title, status, body, target_type, destination_id, poi_id),
       story:stories(id, title, status, slug)`,
    )
    .eq("status", status)
    .order("created_at", { ascending: status === "open" })
    .limit(QUEUE_LIMIT * 2);
  if (error) throw new Error(`report queue: ${error.message}`);
  type Row = {
    id: string;
    reason: string;
    details: string | null;
    status: ReportQueueItem["status"];
    created_at: string;
    resolution_note: string | null;
    review: { id: string; title: string; status: UgcStatus; body: string; target_type: string; destination_id: string | null; poi_id: string | null } | null;
    story: { id: string; title: string; status: UgcStatus; slug: string } | null;
  };
  return Promise.all(
    ((data ?? []) as unknown as Row[]).map(async (r): Promise<ReportQueueItem> => {
      let content: ReportQueueItem["content"] = null;
      if (r.review) {
        const target: ReviewTarget =
          r.review.poi_id ? { type: "poi", id: r.review.poi_id } : r.review.destination_id ? { type: "destination", id: r.review.destination_id } : { type: "company" };
        const info = await reviewTargetInfo(target);
        content = { kind: "review", id: r.review.id, title: r.review.title, status: r.review.status, body: r.review.body, targetName: info?.name ?? "" };
      } else if (r.story) {
        content = { kind: "story", id: r.story.id, title: r.story.title, status: r.story.status, slug: r.story.slug };
      }
      return {
        id: r.id,
        reason: r.reason,
        details: r.details,
        status: r.status,
        createdAt: r.created_at,
        resolutionNote: r.resolution_note,
        content,
      };
    }),
  );
}

/** Counts for the tabs and the admin home. */
export async function getQueueCounts(supabase: Client): Promise<{ reviews: number; stories: number; reports: number }> {
  const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  const [reviews, stories, reports] = await Promise.all([
    count(supabase.from("reviews").select("id", { count: "exact", head: true }).eq("status", "pending")),
    count(supabase.from("stories").select("id", { count: "exact", head: true }).eq("status", "pending")),
    count(supabase.from("content_reports").select("id", { count: "exact", head: true }).eq("status", "open")),
  ]);
  return { reviews, stories, reports };
}
