import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RatingStars } from "@/components/reviews/rating-stars";
import { UgcStatusBadge } from "@/components/reviews/status-badge";
import { LoadingBlock } from "@/components/ui/loading";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { getMyReviews } from "@/lib/reviews/mine";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "My reviews" };

export default function MyReviewsPage() {
  return (
    <div className="container-page max-w-3xl py-12">
      <p className="text-sm">
        <Link href={routes.account} className="text-lagoon-700 hover:underline">
          My account
        </Link>
      </p>
      <h1 className="mt-1 text-3xl font-bold">My reviews</h1>
      <Suspense fallback={<LoadingBlock className="mt-6 h-40 w-full" />}>
        <Reviews />
      </Suspense>
    </div>
  );
}

async function Reviews() {
  await requireUser(routes.myReviews);
  const reviews = await getMyReviews();
  if (!reviews.length) {
    return (
      <p className="mt-6 rounded-xl border p-6 text-muted-foreground">
        You haven&apos;t written a review yet. Open any beach, island or activity you&apos;ve been to and choose{" "}
        <strong>Write a review</strong>, or{" "}
        <Link href={routes.writeReview({ type: "company" })} className="font-semibold text-lagoon-700 hover:underline">
          review your trip with Andaman Chalo
        </Link>
        .
      </p>
    );
  }
  return (
    <ul className="mt-6 space-y-4">
      {reviews.map((r) => (
        <li key={r.id} className="rounded-xl border p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              {r.targetUrl ? (
                <Link href={r.targetUrl} className="font-semibold text-lagoon-700 hover:underline">
                  {r.targetName}
                </Link>
              ) : (
                <span className="font-semibold">{r.targetName}</span>
              )}
            </p>
            <UgcStatusBadge status={r.status} />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <RatingStars value={r.rating} />
            <h2 className="font-semibold">{r.title}</h2>
          </div>
          <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{r.body}</p>
          {r.status === "rejected" && r.rejectionReason ? (
            <p className="mt-2 rounded-lg bg-destructive/5 p-3 text-sm">
              <strong>Moderator&apos;s note:</strong> {r.rejectionReason}
            </p>
          ) : null}
          {r.status === "removed" && r.rejectionReason ? (
            <p className="mt-2 rounded-lg bg-muted p-3 text-sm">
              <strong>Removed:</strong> {r.rejectionReason}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>Updated {formatDate(r.updatedAt)}</span>
            {r.status === "approved" ? (
              <span>
                {r.helpfulCount} found it helpful{r.verified ? " · Verified" : ""}
              </span>
            ) : null}
            {r.status !== "removed" ? (
              <Link href={routes.writeReview(r.target)} className="font-semibold text-lagoon-700 hover:underline">
                Edit
              </Link>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
