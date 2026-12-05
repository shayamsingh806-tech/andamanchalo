import Link from "next/link";
import { MessageSquarePlus, ThumbsUp } from "lucide-react";
import { RatingStars } from "@/components/reviews/rating-stars";
import { ReviewList } from "@/components/reviews/review-list";
import type { RatingSummary } from "@/lib/data/pages";
import { monthLong } from "@/lib/format";
import { getReviewsPage } from "@/lib/reviews/data";
import { ASPECT_LABELS, DEFAULT_REVIEW_QUERY, type Aspect, type ReviewTarget } from "@/lib/reviews/schema";
import type { ReviewView } from "@/lib/reviews/types";
import { routes } from "@/lib/routes";
import { Section } from "./section";

/**
 * Traveller reviews block (spec §4 block 10, §9): the rating breakdown,
 * "X% recommend", aspect averages, then the reviews themselves (first page
 * in the HTML; sorting and filtering in the browser). Every number comes
 * from our own moderated reviews; with none yet it says so rather than
 * showing a placeholder rating.
 */
export async function ReviewsSummary({
  summary,
  name,
  target,
  title,
}: {
  summary: RatingSummary | null;
  name: string;
  target: ReviewTarget;
  title?: string;
}) {
  const writeHref = routes.writeReview(target);
  const first = summary ? await getReviewsPage(target, DEFAULT_REVIEW_QUERY) : null;
  const aspects = summary ? (Object.entries(summary.aspects) as [Aspect, number][]) : [];

  return (
    <Section title={title ?? `What do travellers say about ${name}?`} id="reviews">
      {summary && summary.average != null ? (
        <div className="space-y-6">
          <div className="grid gap-6 rounded-2xl border p-5 sm:grid-cols-[auto_1fr] sm:p-6">
            <div className="text-center sm:pr-6">
              <p className="font-heading text-5xl font-bold text-ink">{summary.average.toFixed(1)}</p>
              <RatingStars value={summary.average} className="mt-1 justify-center" />
              <p className="mt-1 text-sm text-muted-foreground">
                {summary.count} {summary.count === 1 ? "review" : "reviews"}
                {summary.verifiedCount > 0 && `, ${summary.verifiedCount} verified`}
              </p>
              {summary.recommendPct != null ? (
                <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-lagoon-50 px-3 py-1 text-sm font-semibold text-lagoon-700">
                  <ThumbsUp className="size-4" aria-hidden />
                  {Math.round(summary.recommendPct)}% recommend
                </p>
              ) : null}
            </div>
            <div className="space-y-4">
              <div>
                <h3 className="sr-only">Rating breakdown</h3>
                <ul className="space-y-1.5">
                  {[5, 4, 3, 2, 1].map((stars) => {
                    const n = summary.distribution[stars - 1]!;
                    const pct = summary.count ? Math.round((n / summary.count) * 100) : 0;
                    return (
                      <li key={stars} className="flex items-center gap-2 text-sm">
                        <span className="w-12 shrink-0">{stars} star</span>
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                          <span className="block h-full rounded-full bg-coral" style={{ width: `${pct}%` }} />
                        </span>
                        <span className="w-10 shrink-0 text-right text-muted-foreground">
                          {n}
                          <span className="sr-only"> reviews</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">
                  &ldquo;Recommend&rdquo; is the share of 4- and 5-star reviews.
                </p>
              </div>
              {aspects.length ? (
                <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  {aspects.map(([aspect, value]) => (
                    <div key={aspect} className="flex items-center justify-between gap-2">
                      <dt>{ASPECT_LABELS[aspect]}</dt>
                      <dd className="flex items-center gap-1.5">
                        <RatingStars value={value} className="[&_svg]:size-3" />
                        <span className="w-7 text-right text-muted-foreground">{value.toFixed(1)}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {summary.bestMonth && summary.bestMonthReviews ? (
                <p className="text-sm">
                  Travellers who visited in <strong>{monthLong(summary.bestMonth)}</strong> left the most 4- and 5-star
                  reviews ({summary.bestMonthReviews}).
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Every review is read by our moderators before it&apos;s published. We show every rating, good or bad.
            </p>
            <WriteLink href={writeHref} />
          </div>

          {first ? <ReviewList target={target} initial={first} totalAll={summary.count} /> : null}
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-muted-foreground">
            No traveller reviews yet. {target.type === "company" ? `Travelled with ${name}?` : `Been to ${name}?`} Your
            review helps other travellers.
          </p>
          <WriteLink href={writeHref} />
        </div>
      )}
    </Section>
  );
}

function WriteLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      rel="nofollow"
      className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold text-lagoon-700 hover:bg-lagoon-50"
    >
      <MessageSquarePlus className="size-4" aria-hidden /> Write a review
    </Link>
  );
}

/** The first page of reviews, as Review JSON-LD input (attractions and activities only). */
export function reviewsForJsonLd(reviews: ReviewView[]) {
  return reviews.map((r) => ({
    title: r.title,
    body: r.body,
    rating: r.rating,
    publishedAt: r.publishedAt,
    authorName: r.author?.displayName ?? "A traveller",
    authorPath: r.author ? routes.traveller(r.author.username) : null,
  }));
}
