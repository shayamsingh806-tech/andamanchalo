import type { Metadata } from "next";
import Link from "next/link";
import { Fact, PolicyPage, type PolicySection } from "@/components/trust/policy-page";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";
import { business, site, TODO } from "@/lib/site";
import { TRUST_PAGES } from "@/lib/trust/pages";

/*
 * /terms: rules for using the site, accounts, posting, AI features and
 * quotes. A DRAFT for legal review (TRUST_PAGES.terms.review); the parts
 * that are business or legal decisions are TODO-VERIFY and block a
 * production build until filled in (scripts/predeploy.mts).
 */

export const ensureStatic = "navigation";

const page = TRUST_PAGES.terms;

export const metadata: Metadata = pageMetadata({
  title: page.title,
  description: page.description,
  path: page.path,
});

const a = "text-lagoon-700 underline underline-offset-2";

const sections: PolicySection[] = [
  {
    id: "agreement",
    title: "Who are these terms with?",
    body: (
      <p>
        This website is run by <Fact value={business.legalName} />, <Fact value={business.address} /> (
        {business.legalName === site.name ? null : <>&ldquo;Andaman Chalo&rdquo;, </>}&ldquo;we&rdquo;). By using it you agree to these terms. If you book a trip with us, the booking
        confirmation and our{" "}
        <Link href={routes.cancellation} className={a}>
          cancellation and refund policy
        </Link>{" "}
        also apply.
      </p>
    ),
  },
  {
    id: "accounts",
    title: "Who can have an account?",
    body: (
      <ul>
        <li>You must be 18 or older to create an account, post, or send an enquiry.</li>
        <li>Keep access to your email (or Google account) secure: anyone who can read your sign-in codes can use your account.</li>
        <li>One person, one account. Don&apos;t pretend to be someone else.</li>
        <li>We may suspend or close an account that breaks these terms, and we&apos;ll tell you why.</li>
        <li>
          You can delete your account at any time from{" "}
          <Link href={routes.account} className={a}>
            your account page
          </Link>
          .
        </li>
      </ul>
    ),
  },
  {
    id: "our-guides",
    title: "Can I rely on the travel information?",
    body: (
      <>
        <p>
          We work hard to keep our guides accurate, and facts that change show when we last checked them. But ferry timings,
          prices, permits, entry rules and weather in the islands change, sometimes at short notice. Always confirm with the
          operator or the authorities before you travel.
        </p>
        <p>
          You are responsible for your own travel documents, permits and safety, including following lifeguard, forest
          department and dive operator instructions.
        </p>
      </>
    ),
  },
  {
    id: "ai",
    title: "What about AI answers and AI trip plans?",
    body: (
      <p>
        Search answers and trip plans are written by AI from our own guides, and checked by our rules (opening days, ferry days
        and more), but they can still be wrong or out of date. Treat them as a starting point, check the linked pages, and
        don&apos;t rely on them for safety, medical or legal decisions.
      </p>
    ),
  },
  {
    id: "your-content",
    title: "What are the rules for reviews, stories and photos?",
    body: (
      <>
        <ul>
          <li>Post only your own experiences, and photos you took or have the right to share.</li>
          <li>
            Follow the rules in{" "}
            <Link href={routes.howWeReview} className={a}>
              how we review
            </Link>
            : no ads, links, other people&apos;s personal details, abuse or fake reviews.
          </li>
          <li>
            You keep ownership of what you post. You give us a non-exclusive, royalty-free, worldwide licence to show it on
            Andaman Chalo with your display name, for as long as it&apos;s published. We
            may fix formatting, but we don&apos;t change what you say.
          </li>
          <li>You can edit or delete your posts. Deleting your account deletes them.</li>
        </ul>
      </>
    ),
  },
  {
    id: "quotes",
    title: "How do quotes and bookings work?",
    body: (
      <ul>
        <li>A quote is an offer, not a booking. Prices in a quote can change until the booking is confirmed in writing and paid.</li>
        <li>
          When you book, we arrange hotels, transfers, ferries and activities with local providers.{" "}
          <Fact value={`${TODO} whether Andaman Chalo acts as the provider of the package or as an agent for each provider, and what that means for liability`} />
        </li>
        <li>
          Payments: <Fact value={`${TODO} how and when customers pay (deposit, balance, accepted methods)`} />
        </li>
        <li>
          Cancellations and refunds follow our{" "}
          <Link href={routes.cancellation} className={a}>
            cancellation and refund policy
          </Link>
          .
        </li>
        <li>
          Some links take you to partner sites (hotels, activities, transport). Bookings made there are with that partner, on
          their terms; we may earn a commission.
        </li>
      </ul>
    ),
  },
  {
    id: "acceptable-use",
    title: "What can't I do on the site?",
    body: (
      <ul>
        <li>Break the law, or help anyone else do so.</li>
        <li>Try to get into accounts or parts of the site that aren&apos;t yours, or test our security without written permission.</li>
        <li>Send spam, or use bots to post, search or send forms.</li>
        <li>Copy large parts of the site, or scrape it in ways that ignore our robots.txt or overload our servers.</li>
      </ul>
    ),
  },
  {
    id: "our-content",
    title: "Can I use your content?",
    body: (
      <p>
        Our guides, photos and design belong to Andaman Chalo or the people who licensed them to us. You&apos;re welcome to
        link to any page and quote short passages with a link back. For anything more, ask us first.
      </p>
    ),
  },
  {
    id: "liability",
    title: "What are you responsible for?",
    body: (
      <p>
        <Fact value={`${TODO} limitation of liability clause, drafted by your lawyer under Indian law (and the Consumer Protection Act 2019 for bookings)`} />
      </p>
    ),
  },
  {
    id: "law",
    title: "Which law applies?",
    body: (
      <p>
        These terms are governed by the laws of India. Disputes go to the courts at <Fact value={`${TODO} city for jurisdiction`} />,
        without taking away any right you have as a consumer to bring a claim where you live.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Will these terms change?",
    body: (
      <p>
        We may update these terms; the date at the top shows the latest version. Bookings already confirmed stay under the terms
        that applied when you booked. Questions? Use our{" "}
        <Link href={routes.contact} className={a}>
          contact page
        </Link>
        .
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <PolicyPage
      crumbs={[{ name: page.label, href: page.path }]}
      eyebrow="Legal"
      title={page.title}
      updated={page.updated}
      review={page.review}
      intro={<p>The rules for using Andaman Chalo: your account, what you post, our AI features, quotes and bookings.</p>}
      sections={sections}
    />
  );
}
