import type { Metadata } from "next";
import Link from "next/link";
import { Fact, PolicyPage, type PolicySection } from "@/components/trust/policy-page";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";
import { business, isTodo, TODO } from "@/lib/site";
import { TRUST_PAGES } from "@/lib/trust/pages";

/*
 * /editorial-policy (spec §6 E-E-A-T): how guides are written, sourced and
 * checked, how AI is used, how the site makes money and how to report a
 * mistake. The AI section describes what lib/search and lib/itinerary do;
 * the parts that are business decisions are TODO-VERIFY for the owners.
 */

export const ensureStatic = "navigation";

const page = TRUST_PAGES.editorialPolicy;

export const metadata: Metadata = pageMetadata({
  title: page.title,
  description: page.description,
  path: page.path,
});

const a = "text-lagoon-700 underline underline-offset-2";

const sections: PolicySection[] = [
  {
    id: "who-writes",
    title: "Who writes our guides?",
    body: (
      <>
        <p>
          Every guide names its author, with a link to their profile: who they are, their experience in the islands and the
          pages they look after. Where a second person has checked the facts, they are named as &ldquo;Fact-checked
          by&rdquo;. Some pages are written by the team together and carry the team&apos;s name.
        </p>
        <p>
          Meet them on our{" "}
          <Link href={routes.about} className={a}>
            about page
          </Link>
          .
        </p>
      </>
    ),
  },
  {
    id: "sources",
    title: "Where do our facts come from?",
    body: (
      <>
        <p>
          Our own visits and local knowledge come first. For facts that change, such as ferry timings, entry fees and
          permits, we check the official source (the Andaman &amp; Nicobar Administration, ferry operators, the forest
          department) and the date we checked it.
        </p>
        <ul>
          <li>Facts that change show a &ldquo;Last verified&rdquo; date, with the sources listed under them.</li>
          <li>
            We don&apos;t publish a price, timing, fee, distance or phone number we haven&apos;t checked. Where we&apos;re
            still checking, we leave the fact out rather than guess.
          </li>
          <li>Prices and timings change often in the islands. Always confirm with the operator before you travel.</li>
        </ul>
      </>
    ),
  },
  {
    id: "updates",
    title: "How do we keep pages up to date?",
    body: (
      <p>
        Each page shows when it was last updated. Our editors get a list of pages whose facts haven&apos;t been checked for a
        while and recheck them. <Fact value={`${TODO} how often you recheck pages (for example every 6 months, and before each season)`} />
      </p>
    ),
  },
  {
    id: "ai",
    title: "How do we use AI?",
    body: (
      <>
        <ul>
          <li>
            <strong>Search answers.</strong> The short answer at the top of a search is written by AI only from our own pages,
            with links to the pages it used. If our pages don&apos;t answer the question, it says so instead of guessing.
          </li>
          <li>
            <strong>Trip planner.</strong> The AI builds a draft plan only from places, activities and routes in our guides.
            The plan is then checked for opening days, ferry days and diving before flights, and you can change every part
            of it.
          </li>
          <li>
            <strong>Review checks.</strong> AI flags possible spam or personal details in reviews for our moderators. A person
            decides whether a review is published.
          </li>
          <li>
            <strong>Writing guides.</strong>{" "}
            <Fact value={`${TODO} say whether AI helps draft guides, and how an editor checks AI-drafted text before it is published`} />
          </li>
        </ul>
        <p>AI answers are marked as AI-generated where they appear.</p>
      </>
    ),
  },
  {
    id: "money",
    title: "How do we make money?",
    body: (
      <>
        <ul>
          <li>When you ask for a quote, our team plans and prices the trip, and we earn money if you book it with us.</li>
          <li>
            Some links to hotels, activities or transport are affiliate links: if you book through one, the partner may pay us
            a commission, at no extra cost to you.
          </li>
        </ul>
        <p>
          No business can pay to be included in a guide, to rank higher, or to change what we write or which reviews are
          shown. <Fact value={`${TODO} confirm this list is complete (for example: no sponsored posts, no paid placements) and how affiliate links are labelled`} />
        </p>
      </>
    ),
  },
  {
    id: "corrections",
    title: "How do I report a mistake?",
    body: (
      <p>
        Tell us on our{" "}
        <Link href={routes.contact} className={a}>
          contact page
        </Link>
        {!isTodo(business.email) ? (
          <>
            {" "}
            or at <a href={`mailto:${business.email}`} className={a}>{business.email}</a>
          </>
        ) : null}
        , with the page and what&apos;s wrong. We check every report, fix confirmed mistakes and update the page&apos;s
        &ldquo;Last updated&rdquo; date.
      </p>
    ),
  },
];

export default function EditorialPolicyPage() {
  return (
    <PolicyPage
      crumbs={[{ name: page.label, href: page.path }]}
      eyebrow="Trust"
      title={page.title}
      updated={page.updated}
      review={page.review}
      intro={
        <p>
          Andaman Chalo is a travel guide to the Andaman Islands. This page explains who writes it, where our facts come from,
          how we use AI and how we make money, so you can judge how far to trust what you read. For reviews written by
          travellers, see{" "}
          <Link href={routes.howWeReview} className={a}>
            how we review
          </Link>
          .
        </p>
      }
      sections={sections}
    />
  );
}
