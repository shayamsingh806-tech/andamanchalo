import { routes } from "@/lib/routes";
import { TODO } from "@/lib/site";

/*
 * The trust and legal pages (spec §10): titles, descriptions, when their
 * text last changed and whether they still need review. Used by the pages,
 * their share images, the sitemap and the pre-deploy check.
 *
 * `review` holds a TODO-VERIFY note until someone qualified has read the
 * page. Legal pages are critical: a production build refuses to run while
 * their note is there (scripts/predeploy.mts). After the review, set it to
 * null and update `updated`.
 */

export interface TrustPageInfo {
  path: string;
  title: string;
  /** Short label for breadcrumbs and share images. */
  label: string;
  description: string;
  /** ISO date the wording last changed. */
  updated: string;
  review: string | null;
  /** Blocks a production build while `review` is set. */
  critical: boolean;
}

const LAWYER = `${TODO} have a lawyer review this page (Indian law, DPDP Act 2023) before launch`;
const OWNER = `${TODO} check that this describes how your team really works`;

export const TRUST_PAGES = {
  about: {
    path: routes.about,
    title: "About Andaman Chalo",
    label: "About us",
    description: "Who we are, how we plan Andaman trips, and the licences and partners behind Andaman Chalo.",
    updated: "2026-12-05",
    review: null,
    critical: false,
  },
  contact: {
    path: routes.contact,
    title: "Contact Andaman Chalo",
    label: "Contact us",
    description: "Ask us about an Andaman trip: send a message, email us, or chat on WhatsApp.",
    updated: "2026-12-05",
    review: null,
    critical: false,
  },
  howWeReview: {
    path: routes.howWeReview,
    title: "How Reviews Work on Andaman Chalo",
    label: "How we review",
    description:
      "Who can write a review, how moderation works, what verified means, and why we never remove a review for being negative.",
    updated: "2026-12-05",
    review: OWNER,
    critical: false,
  },
  editorialPolicy: {
    path: routes.editorialPolicy,
    title: "Editorial Policy: How We Research and Check Facts",
    label: "Editorial policy",
    description:
      "How our Andaman guides are written, sourced and fact-checked, how AI is used, how we make money and how to report a mistake.",
    updated: "2026-12-05",
    review: OWNER,
    critical: false,
  },
  privacy: {
    path: routes.privacy,
    title: "Privacy Policy",
    label: "Privacy policy",
    description: "What personal data Andaman Chalo collects, why, who processes it, how long we keep it and your rights under Indian law.",
    updated: "2026-12-05",
    review: LAWYER,
    critical: true,
  },
  terms: {
    path: routes.terms,
    title: "Terms of Use",
    label: "Terms of use",
    description: "The rules for using Andaman Chalo: accounts, reviews and stories, AI features, quotes and our responsibilities.",
    updated: "2026-12-05",
    review: LAWYER,
    critical: true,
  },
  cancellation: {
    path: routes.cancellation,
    title: "Cancellation and Refund Policy",
    label: "Cancellation & refunds",
    description: "How cancellations, changes and refunds work for trips booked through Andaman Chalo.",
    updated: "2026-12-05",
    review: LAWYER,
    critical: true,
  },
  cookies: {
    path: routes.cookies,
    title: "Cookie Policy",
    label: "Cookie policy",
    description: "The cookies and browser storage Andaman Chalo uses, which are optional, and how to change your choice.",
    updated: "2026-12-05",
    review: LAWYER,
    critical: true,
  },
} satisfies Record<string, TrustPageInfo>;

export type TrustPageKey = keyof typeof TRUST_PAGES;
