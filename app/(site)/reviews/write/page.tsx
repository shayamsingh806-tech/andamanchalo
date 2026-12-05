import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReviewForm } from "@/components/reviews/review-form";
import { LoadingBlock } from "@/components/ui/loading";
import { requireUser } from "@/lib/auth/session";
import { reviewTargetInfo } from "@/lib/reviews/data";
import { getMyReviewFor } from "@/lib/reviews/mine";
import { ASPECTS_FOR, reviewTargetSchema, type ReviewTarget } from "@/lib/reviews/schema";
import { routes } from "@/lib/routes";

/*
 * /reviews/write?poi=<id> | ?destination=<id> | ?company=1. Login required;
 * opens the traveller's existing review of the item for editing if there is
 * one (one review per traveller per item). Not indexed.
 */

export const metadata: Metadata = { title: "Write a review", robots: { index: false, follow: false } };

type Search = Record<string, string | string[] | undefined>;

function targetFrom(sp: Search): ReviewTarget | null {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const candidate = one(sp.poi)
    ? { type: "poi", id: one(sp.poi) }
    : one(sp.destination)
      ? { type: "destination", id: one(sp.destination) }
      : one(sp.company)
        ? { type: "company" }
        : null;
  const parsed = reviewTargetSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

export default function WriteReviewPage({ searchParams }: PageProps<"/reviews/write">) {
  return (
    <div className="container-page max-w-3xl py-10">
      <Suspense fallback={<LoadingBlock className="h-96 w-full" />}>
        <WriteReview searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function WriteReview({ searchParams }: { searchParams: Promise<Search> }) {
  const target = targetFrom(await searchParams);
  if (!target) notFound();
  const user = await requireUser(routes.writeReview(target));
  const info = await reviewTargetInfo(target);
  if (!info) notFound();
  const existing = await getMyReviewFor(target);

  return (
    <>
      <p className="text-sm">
        <Link href={info.url} className="text-lagoon-700 hover:underline">
          {info.name}
        </Link>
      </p>
      <h1 className="mt-1 text-3xl font-bold">
        {existing ? "Edit your review of" : "Review"} {info.kind === "company" ? "your trip with Andaman Chalo" : info.name}
      </h1>
      {existing?.status === "removed" ? (
        <p className="mt-6 rounded-lg border p-4">
          Your review of {info.name} was removed by our moderators, so it can&apos;t be edited. See{" "}
          <Link href={routes.myReviews} className="font-semibold text-lagoon-700 hover:underline">
            My reviews
          </Link>{" "}
          for details.
        </p>
      ) : (
        <div className="mt-6">
          <ReviewForm
            target={target}
            targetName={info.name}
            targetUrl={info.url}
            aspects={ASPECTS_FOR[info.kind]}
            userId={user.id}
            existing={existing}
          />
        </div>
      )}
    </>
  );
}
