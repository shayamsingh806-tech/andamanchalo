import type { Metadata } from "next";
import Link from "next/link";
import { Fact, PolicyPage, type PolicySection } from "@/components/trust/policy-page";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";
import { business, TODO } from "@/lib/site";
import { TRUST_PAGES } from "@/lib/trust/pages";

/*
 * /cancellation-refund-policy: how cancellations and refunds work for trips
 * booked through Andaman Chalo. The structure is drafted; every charge,
 * deadline and timeline is a business decision, so each one is TODO-VERIFY
 * (never invented). Production builds refuse to run until they are filled
 * in and a lawyer has reviewed the page (scripts/predeploy.mts).
 */

export const ensureStatic = "navigation";

const page = TRUST_PAGES.cancellation;

export const metadata: Metadata = pageMetadata({
  title: page.title,
  description: page.description,
  path: page.path,
});

const a = "text-lagoon-700 underline underline-offset-2";

const sections: PolicySection[] = [
  {
    id: "scope",
    title: "What does this policy cover?",
    body: (
      <>
        <p>
          Trips you book and pay for through Andaman Chalo: packages, hotels, transfers, ferries and activities that our team
          arranges for you. Your booking confirmation may add terms for a particular trip; if it does, it says so.
        </p>
        <p>
          It doesn&apos;t cover bookings you make directly on a partner&apos;s site after following a link from our pages. Those
          follow that partner&apos;s own cancellation rules.
        </p>
      </>
    ),
  },
  {
    id: "how-to-cancel",
    title: "How do I cancel?",
    body: (
      <p>
        Tell us in writing, by email to <Fact value={business.email} /> or on WhatsApp, with your booking reference. Your
        cancellation counts from the time we receive it, and we&apos;ll confirm it in writing.
      </p>
    ),
  },
  {
    id: "charges",
    title: "How much does it cost to cancel?",
    body: (
      <>
        <p>
          <Fact value={`${TODO} cancellation charges by how long before travel you cancel (for example a table of days before arrival and the share of the trip price kept)`} />
        </p>
        <p>
          Some parts of a trip can&apos;t be refunded once booked, whatever the date: <Fact value={`${TODO} list them (for example certain ferry tickets, flights, permits or hotel rates booked as non-refundable)`} />.
          We&apos;ll point these out in your quote before you book.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Can I change my booking instead?",
    body: (
      <p>
        Often, yes, if hotels and ferries have space. <Fact value={`${TODO} how date or name changes are charged`} />
      </p>
    ),
  },
  {
    id: "if-we-cancel",
    title: "What if a ferry, flight or activity is cancelled?",
    body: (
      <>
        <p>
          Ferries, boats and water activities in the Andamans can be cancelled by operators or the administration because of
          weather or sea conditions. When that happens, we&apos;ll try to rearrange the day or offer an alternative.
        </p>
        <p>
          <Fact value={`${TODO} what you refund or credit when a part of the trip is cancelled by the operator, the weather or the authorities, and when Andaman Chalo itself has to cancel`} />
        </p>
      </>
    ),
  },
  {
    id: "refunds",
    title: "How and when are refunds paid?",
    body: (
      <p>
        Refunds go back to the payment method you used. <Fact value={`${TODO} how many days refunds take once approved, and whether bank or payment gateway charges are deducted`} />
      </p>
    ),
  },
  {
    id: "no-shows",
    title: "What if I don't show up?",
    body: (
      <p>
        <Fact value={`${TODO} no-show policy (for example: no refund for services not used without notice)`} />
      </p>
    ),
  },
  {
    id: "questions",
    title: "Who do I ask?",
    body: (
      <p>
        Contact us on our{" "}
        <Link href={routes.contact} className={a}>
          contact page
        </Link>{" "}
        with your booking reference. If you&apos;re not happy with how we handled a cancellation, you can also use the consumer
        complaint routes open to you under the Consumer Protection Act 2019.
      </p>
    ),
  },
];

export default function CancellationRefundPolicyPage() {
  return (
    <PolicyPage
      crumbs={[{ name: page.label, href: page.path }]}
      eyebrow="Legal"
      title={page.title}
      updated={page.updated}
      review={page.review}
      intro={
        <p>
          Plans change. This page explains how to cancel or change a trip booked through Andaman Chalo, what it costs and how
          refunds work. Read it together with our{" "}
          <Link href={routes.terms} className={a}>
            terms of use
          </Link>
          .
        </p>
      }
      sections={sections}
    />
  );
}
