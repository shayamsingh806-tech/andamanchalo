"use client";

import { MessageSquareReply, ThumbsUp } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";
import { formatDate, monthLong } from "@/lib/format";
import { currentPath, loginHref } from "@/lib/auth/use-session-user";
import { toggleHelpful } from "@/lib/reviews/actions";
import { ASPECT_LABELS, TRAVELLER_TYPE_LABELS, type Aspect } from "@/lib/reviews/schema";
import type { ReviewView } from "@/lib/reviews/types";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { BadgeChip, VerifiedBadge } from "./badges";
import { RatingStars } from "./rating-stars";
import { ReportDialog } from "./report-dialog";

/** "2026-11" -> "November 2026" */
export function visitedLabel(month: string): string {
  const [y, m] = month.split("-");
  return `${monthLong(Number(m))} ${y}`;
}

function HelpfulButton({
  review,
  voted,
  signedIn,
  isOwn,
  onVoted,
}: {
  review: ReviewView;
  voted: boolean;
  signedIn: boolean | undefined;
  isOwn: boolean;
  onVoted: (voted: boolean, count: number) => void;
}) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const count = review.helpfulCount;

  if (signedIn === false) {
    return (
      <Link href={loginHref(currentPath())} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-ink">
        <ThumbsUp className="size-4" aria-hidden /> Helpful{count ? ` (${count})` : ""}
      </Link>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending || isOwn || signedIn === undefined}
        aria-pressed={voted}
        title={isOwn ? "You can't vote for your own review" : undefined}
        onClick={() =>
          start(async () => {
            const result = await toggleHelpful(review.id);
            if (result.ok) {
              setNote(null);
              onVoted(result.voted, result.count);
            } else {
              setNote(result.message);
            }
          })
        }
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors disabled:opacity-60",
          voted ? "border-lagoon bg-lagoon-50 text-lagoon-700" : "text-muted-foreground hover:bg-muted hover:text-ink",
        )}
      >
        <ThumbsUp className={cn("size-4", voted && "fill-lagoon/30")} aria-hidden />
        Helpful{count ? ` (${count})` : ""}
      </button>
      {note ? (
        <span role="alert" className="text-xs text-destructive">
          {note}
        </span>
      ) : null}
    </span>
  );
}

/**
 * One published review: rating, who wrote it (with badges), when they went
 * and with whom, the text, tips, aspect ratings, photos, our team's public
 * reply, and the helpful / report controls.
 */
export function ReviewCard({
  review,
  voted = false,
  signedInUserId,
  onVoted,
  showTarget,
}: {
  review: ReviewView;
  voted?: boolean;
  signedInUserId?: string | null;
  onVoted?: (voted: boolean, count: number) => void;
  /** Link to what was reviewed (profile pages and the /reviews hub). */
  showTarget?: { name: string; url: string } | null;
}) {
  const aspects = Object.entries(review.aspects) as [Aspect, number][];
  const signedIn = signedInUserId === undefined ? undefined : signedInUserId !== null;
  return (
    <article className="space-y-3 rounded-2xl border bg-white p-4 sm:p-5" aria-labelledby={`review-${review.id}`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <RatingStars value={review.rating} />
          <h3 id={`review-${review.id}`} className="text-lg leading-snug font-semibold">
            {review.title}
          </h3>
          {showTarget ? (
            <p className="text-sm">
              Review of{" "}
              <Link href={showTarget.url} className="font-semibold text-lagoon-700 hover:underline">
                {showTarget.name}
              </Link>
            </p>
          ) : null}
        </div>
        {review.verified ? <VerifiedBadge /> : null}
      </header>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        {review.author ? (
          <Link href={routes.traveller(review.author.username)} className="font-semibold text-ink hover:underline">
            {review.author.displayName}
          </Link>
        ) : (
          <span className="font-semibold text-ink">A traveller</span>
        )}
        {review.author?.badges.map((b) => <BadgeChip key={b} badge={b} />)}
        <span aria-hidden>·</span>
        <span>
          Visited {visitedLabel(review.visitedMonth)} · {TRAVELLER_TYPE_LABELS[review.travellerType]}
        </span>
      </p>

      <p className="whitespace-pre-line text-ink/90">{review.body}</p>

      {review.tips ? (
        <div className="rounded-xl bg-sand/60 p-3 text-sm">
          <p className="font-semibold">Tips for other travellers</p>
          <p className="mt-1 whitespace-pre-line">{review.tips}</p>
        </div>
      ) : null}

      {aspects.length ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
          {aspects.map(([aspect, value]) => (
            <div key={aspect} className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">{ASPECT_LABELS[aspect]}</dt>
              <dd>
                <RatingStars value={value} className="[&_svg]:size-3" />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {review.photos.length ? (
        <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Photos from this review">
          {review.photos.map((p) => (
            <li key={p.id} className="shrink-0">
              <a href={p.url} target="_blank" rel="noopener noreferrer">
                <Image
                  src={p.url}
                  alt={p.alt}
                  width={p.width ?? 160}
                  height={p.height ?? 120}
                  sizes="160px"
                  placeholder={p.blurDataUrl ? "blur" : "empty"}
                  blurDataURL={p.blurDataUrl ?? undefined}
                  className="h-28 w-auto rounded-lg object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      {review.response ? (
        <div className="rounded-xl border-l-4 border-lagoon bg-lagoon-50 p-3 text-sm">
          <p className="flex items-center gap-1.5 font-semibold text-lagoon-700">
            <MessageSquareReply className="size-4" aria-hidden /> Response from the Andaman Chalo team
          </p>
          <p className="mt-1 whitespace-pre-line">{review.response.body}</p>
        </div>
      ) : null}

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <span>
          {review.publishedAt ? <>Published {formatDate(review.publishedAt)}</> : null}
          {review.editedAt ? " · edited" : null}
        </span>
        <span className="flex items-center gap-3">
          <HelpfulButton
            review={review}
            voted={voted}
            signedIn={signedIn}
            isOwn={signedInUserId === review.userId}
            onVoted={(v, c) => onVoted?.(v, c)}
          />
          <ReportDialog kind="review" id={review.id} />
        </span>
      </footer>
    </article>
  );
}
