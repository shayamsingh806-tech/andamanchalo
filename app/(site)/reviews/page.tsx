import type { Metadata } from "next";
import Link from "next/link";
import { ContentLayout } from "@/components/content/content-layout";
import { ReviewsSummary } from "@/components/content/reviews-summary";
import { Section } from "@/components/content/section";
import { ReviewFeed } from "@/components/reviews/review-feed";
import { getRatingSummary } from "@/lib/data/pages";
import { getLatestReviews, reviewTargetInfo } from "@/lib/reviews/data";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";

/*
 * /reviews: the reviews hub (spec §3, §9). Reviews of Andaman Chalo itself,
 * the latest reviews from every page, and how reviews work here.
 *
 * No Review or AggregateRating structured data on this page: ratings of our
 * own company are "self-serving" under Google's review snippet policy, and
 * the reviews of places are marked up on the places' own pages.
 */

export const ensureStatic = "navigation";

export const metadata: Metadata = pageMetadata({
  title: "Andaman Chalo Reviews: What Travellers Say",
  description:
    "Reviews of Andaman Chalo and of beaches, islands and activities across the Andamans, from travellers who went. Every rating is shown, good or bad.",
  path: routes.reviews,
});

export default async function ReviewsHubPage() {
  const [company, latest] = await Promise.all([getRatingSummary("company", "company"), getLatestReviews(12)]);
  const items = await Promise.all(
    latest
      .filter((r) => r.target.type !== "company")
      .slice(0, 8)
      .map(async (review) => {
        const info = await reviewTargetInfo(review.target);
        return { review, target: info ? { name: info.name, url: info.url } : null };
      }),
  );

  return (
    <ContentLayout
      crumbs={[{ name: "Reviews", href: routes.reviews }]}
      eyebrow="Traveller reviews"
      title="What travellers say"
      meta="Reviews of Andaman Chalo and of the places and activities in our guide, written by travellers and read by our moderators before they're published."
    >
      <ReviewsSummary
        summary={company}
        name="Andaman Chalo"
        target={{ type: "company" }}
        title="What do travellers say about Andaman Chalo?"
      />

      {items.length ? (
        <Section title="Latest reviews of places and activities" id="latest">
          <ReviewFeed items={items} />
        </Section>
      ) : null}

      <Section title="How do reviews work on Andaman Chalo?" id="how-reviews-work">
        <ul className="max-w-prose list-disc space-y-2 pl-5">
          <li>Only signed-in travellers can write a review, and each traveller can review a place or activity once. They can edit it later.</li>
          <li>Our moderators read every review before it&apos;s published. We never remove a review for being negative, and every rating is shown.</li>
          <li>We don&apos;t pay for reviews or offer anything in return for them, and we don&apos;t ask only happy travellers to write one.</li>
          <li>
            A <strong>Verified traveller</strong> badge means the review is linked to a trip the traveller booked with us, or our
            team checked the visit. Reviews without the badge are still shown.
          </li>
          <li>Our team may reply publicly under a review. Anyone signed in can report a review that breaks the rules.</li>
        </ul>
        <p className="mt-3 text-sm">
          More in{" "}
          <Link href={routes.howWeReview} className="text-lagoon-700 underline underline-offset-2">
            how we review places and moderate traveller reviews
          </Link>
          .
        </p>
      </Section>
    </ContentLayout>
  );
}
