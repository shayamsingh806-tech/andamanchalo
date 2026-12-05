import type { Metadata } from "next";
import Link from "next/link";
import { PolicyPage, type PolicySection } from "@/components/trust/policy-page";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";
import { TRUST_PAGES } from "@/lib/trust/pages";

/*
 * /how-we-review (spec §6, §9): the review honesty rules, moderation and
 * what "Verified traveller" means. Describes how lib/reviews works today;
 * if the moderation rules change, change this page in the same commit.
 */

export const ensureStatic = "navigation";

const page = TRUST_PAGES.howWeReview;

export const metadata: Metadata = pageMetadata({
  title: page.title,
  description: page.description,
  path: page.path,
});

const a = "text-lagoon-700 underline underline-offset-2";

const sections: PolicySection[] = [
  {
    id: "honesty-rules",
    title: "What are our review rules?",
    body: (
      <>
        <p>Three rules we don&apos;t break:</p>
        <ol>
          <li>
            <strong>We never remove a review for being negative.</strong> A review is only rejected if it breaks the rules
            below, whatever its rating.
          </li>
          <li>
            <strong>We don&apos;t pay for reviews or reward them.</strong> No discounts, gifts or prize draws in return for a
            review, and we don&apos;t only ask happy travellers to write one.
          </li>
          <li>
            <strong>Every rating is shown.</strong> Averages and the star breakdown include every published review, from one
            star to five.
          </li>
        </ol>
      </>
    ),
  },
  {
    id: "who-can-review",
    title: "Who can write a review?",
    body: (
      <ul>
        <li>Anyone with an Andaman Chalo account. You sign in with an email code or Google, so each review is tied to a real person.</li>
        <li>You can review each place, activity or our own service once, and edit your review later.</li>
        <li>
          Reviews need at least 50 characters, the month you visited and an overall rating. You can add ratings for value,
          experience, safety, staff and cleanliness, tips for other travellers and up to 6 photos.
        </li>
        <li>We remove the location data (GPS) from your photos before anyone else can see them.</li>
      </ul>
    ),
  },
  {
    id: "moderation",
    title: "How are reviews moderated?",
    body: (
      <>
        <ol>
          <li>
            When you send a review, an automatic check looks for spam, links, phone numbers or email addresses, personal
            details of other people, abuse and text that isn&apos;t about the place. This check uses AI, but it only flags
            things for our team: it never rejects or publishes a review by itself.
          </li>
          <li>A person on our moderation team reads the review and either publishes it or rejects it with a reason.</li>
          <li>We email you either way. If we reject a review, you can edit it and send it again.</li>
        </ol>
        <p>We reject reviews that:</p>
        <ul>
          <li>are not about a real visit, or are about a different place;</li>
          <li>advertise something, or contain links, phone numbers or email addresses;</li>
          <li>share someone else&apos;s personal details, or are abusive, hateful or threatening;</li>
          <li>were written by the business itself, its staff or its competitors, or copy another review.</li>
        </ul>
      </>
    ),
  },
  {
    id: "verified",
    title: "What does “Verified traveller” mean?",
    body: (
      <>
        <p>
          The badge means the review is linked to a trip the traveller enquired about or booked with us, or our team checked
          the visit another way and noted how. Reviews without the badge are not less trustworthy by default; they are
          shown in the same place and count towards the rating in the same way.
        </p>
      </>
    ),
  },
  {
    id: "replies-and-reports",
    title: "Can businesses reply, and can I report a review?",
    body: (
      <ul>
        <li>Our team can reply publicly under any review. Replies are shown under the review, never in place of it.</li>
        <li>
          If you&apos;re signed in, you can report a review that breaks the rules. Our moderators look at every report; a
          review stays up while they check it.
        </li>
        <li>Travellers can mark a review as helpful. Sorting by &ldquo;most helpful&rdquo; uses those votes.</li>
      </ul>
    ),
  },
  {
    id: "our-own-reviews",
    title: "How do we review places ourselves?",
    body: (
      <>
        <p>
          Our guides are written by the people named on each page, and checked by the person named as &ldquo;Fact-checked
          by&rdquo; where there is one. Prices, timings and other facts that change carry a &ldquo;Last verified&rdquo;
          date. We don&apos;t accept payment to include a place, and a business can&apos;t pay to change what we say about
          it.
        </p>
        <p>
          More on how we research, use AI and make money is in our{" "}
          <Link href={routes.editorialPolicy} className={a}>
            editorial policy
          </Link>
          .
        </p>
      </>
    ),
  },
];

export default function HowWeReviewPage() {
  return (
    <PolicyPage
      crumbs={[{ name: page.label, href: page.path }]}
      eyebrow="Trust"
      title={page.title}
      updated={page.updated}
      review={page.review}
      intro={
        <p>
          Reviews on Andaman Chalo are written by travellers and read by a person before they&apos;re published. This page
          explains who can write one, how we moderate them and what our badges mean. Read the latest on our{" "}
          <Link href={routes.reviews} className={a}>
            reviews page
          </Link>
          .
        </p>
      }
      sections={sections}
    />
  );
}
