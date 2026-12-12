import type { Metadata } from "next";
import Link from "next/link";
import { Fact, PolicyPage, type PolicySection } from "@/components/trust/policy-page";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";
import { business, isTodo, site } from "@/lib/site";
import { TRUST_PAGES } from "@/lib/trust/pages";

/*
 * /privacy-policy (spec §10): written for India's Digital Personal Data
 * Protection Act 2023, with GDPR basics for visitors from the EU/UK.
 *
 * This is a DRAFT that describes what the code really does (tables in
 * supabase/migrations, services in .env.example, retention in the
 * maintenance job). It is not legal advice: a lawyer must review it before
 * launch, and production builds refuse to run until TRUST_PAGES.privacy
 * .review is cleared and every TODO-VERIFY below is filled in
 * (scripts/predeploy.mts). If you add a table, a service or a cookie, update
 * this page in the same change.
 *
 * Facts filled in on 2026-12-12, and what to update if they change:
 * - Data location: the Supabase project and Vercel functions (vercel.json
 *   regions) are both in Mumbai. Move either and update "sharing" and
 *   "transfers".
 * - Search provider: Voyage AI (EMBEDDINGS_PROVIDER=voyage).
 * - Enquiries are anonymised after 24 months: set the same number in
 *   Admin → Settings → Privacy (null there means they're kept forever).
 * - Backups: Supabase keeps none on the Free plan and 7 days on Pro (Team:
 *   14, Enterprise: 30, per supabase.com/docs/guides/platform/backups).
 * - Grievances: DPDP Rules 2025, rule 14(3): a reasonable period, at most 90
 *   days.
 */

export const ensureStatic = "navigation";

const page = TRUST_PAGES.privacy;

export const metadata: Metadata = pageMetadata({
  title: page.title,
  description: page.description,
  path: page.path,
});

const a = "text-lagoon-700 underline underline-offset-2";

/**
 * "at <email>", or "through our contact page" while the grievance email is
 * still a placeholder (development also shows the TODO chip), so the
 * sentence reads correctly either way.
 */
const ReachGrievanceOfficer = () =>
  isTodo(business.grievanceEmail) ? (
    <>
      through{" "}
      <Link href={routes.contact} className={a}>
        our contact page
      </Link>
      <Fact value={business.grievanceEmail} />
    </>
  ) : (
    <>
      at{" "}
      <a href={`mailto:${business.grievanceEmail}`} className={a}>
        {business.grievanceEmail}
      </a>
    </>
  );

const sections: PolicySection[] = [
  {
    id: "who-we-are",
    title: "Who is responsible for your data?",
    body: (
      <>
        <p>
          <Fact value={business.legalName} /> ({business.legalName === site.name ? null : <>&ldquo;Andaman Chalo&rdquo;, </>}&ldquo;we&rdquo;), <Fact value={business.address} />,
          decides how and why your personal data is used. Under India&apos;s Digital Personal Data Protection Act 2023 (DPDP
          Act) we are the &ldquo;data fiduciary&rdquo;; under the EU and UK GDPR we are the &ldquo;controller&rdquo;.
        </p>
        <p>
          Our grievance officer
          {isTodo(business.grievanceOfficer) ? <Fact value={business.grievanceOfficer} /> : `, ${business.grievanceOfficer},`}{" "}
          handles privacy questions, requests and complaints. You can reach them <ReachGrievanceOfficer />.
        </p>
      </>
    ),
  },
  {
    id: "what-we-collect",
    title: "What personal data do we collect?",
    body: (
      <>
        <p>Only what you give us or what we need to run the site:</p>
        <ul>
          <li>
            <strong>Your account.</strong> Your email address; the name and username you choose; and, if you add them, a profile
            photo, a short bio, your home city and country. If you sign in with Google, Google shares your name, email address
            and profile picture with us.
          </li>
          <li>
            <strong>Enquiries and quote requests.</strong> Your name, email address, phone number if you give one, whether we
            may reply on WhatsApp, your travel dates, group size, budget, message and the trip plan you send, plus the page you
            sent it from and the version of the consent text you agreed to.
          </li>
          <li>
            <strong>Reviews and stories.</strong> What you write, your ratings, the month you visited, your traveller type and
            your photos. We remove location (GPS) data from photos before anyone else can see them. Published reviews and
            stories are public and show your display name.
          </li>
          <li>
            <strong>Saved trips</strong> you build in the trip planner, and the &ldquo;helpful&rdquo; votes and reports you
            make.
          </li>
          <li>
            <strong>Searches.</strong> What you type in the search box, after we remove anything that looks like an email
            address or phone number. Search records are not linked to your account; they carry a code that changes every day,
            so searches can&apos;t be linked across days.
          </li>
          <li>
            <strong>Technical data.</strong> To stop spam and abuse we use your IP address, but we store only a one-way keyed
            hash of it (and of your browser type, for reviews and stories), never the address itself. Our hosting provider
            keeps short-lived server logs for security.
          </li>
          <li>
            <strong>Analytics, only if you agree.</strong> See{" "}
            <Link href={routes.cookies} className={a}>
              our cookie policy
            </Link>
            .
          </li>
        </ul>
        <p>We don&apos;t ask for, and ask you not to send us, government ID numbers, health information or payment card details.</p>
      </>
    ),
  },
  {
    id: "why",
    title: "Why do we use it, and on what legal basis?",
    body: (
      <div className="overflow-x-auto">
        <table>
          <caption className="sr-only">Purposes and legal bases</caption>
          <thead>
            <tr>
              <th scope="col">Purpose</th>
              <th scope="col">DPDP Act</th>
              <th scope="col">GDPR</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Running your account, saving trips, publishing your reviews and stories</td>
              <td>Your consent when you sign up and post</td>
              <td>Performing our contract with you</td>
            </tr>
            <tr>
              <td>Replying to enquiries, preparing quotes and arranging a trip you ask us to book</td>
              <td>Your consent (the box you tick on the form)</td>
              <td>Steps you ask for before a contract, and the contract</td>
            </tr>
            <tr>
              <td>Stopping spam, fraud and abuse; keeping the site secure</td>
              <td>Legitimate uses allowed by the Act, and your consent</td>
              <td>Our legitimate interests</td>
            </tr>
            <tr>
              <td>Understanding which pages and searches help travellers (search records, analytics)</td>
              <td>Your consent (analytics); search records are not linked to you</td>
              <td>Consent (analytics); legitimate interests (search records)</td>
            </tr>
            <tr>
              <td>Keeping business and tax records, and meeting legal requests</td>
              <td>Compliance with law</td>
              <td>Legal obligation</td>
            </tr>
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: "sharing",
    title: "Who do we share it with?",
    body: (
      <>
        <p>We don&apos;t sell your personal data. We share it only with the services that run the site for us, under contracts that limit what they can do with it:</p>
        <ul>
          <li>
            <strong>Supabase</strong>: our database, sign-in and photo storage. Your data is stored in Mumbai, India.
          </li>
          <li>
            <strong>Vercel</strong>: hosts the website. The code that handles your requests runs in Mumbai, India, and
            pages are delivered through Vercel&apos;s worldwide network.
          </li>
          <li>
            <strong>Anthropic</strong> (AI): your search questions, the trip details you give the trip planner, and the text of
            reviews and stories for the spam check. It is not sent your name or email address.
          </li>
          <li>
            <strong>Voyage AI</strong> (search): the text of your search, to find matching pages.
          </li>
          <li>
            <strong>Resend</strong>: sends our emails, such as replies about your review. Sign-in codes are sent by Supabase.
          </li>
          <li>
            <strong>Cloudflare Turnstile</strong>: checks that forms are sent by a person, not a bot.
          </li>
          <li>
            <strong>Upstash</strong>: counts requests to enforce rate limits. It only sees hashed keys.
          </li>
          <li>
            <strong>OpenStreetMap</strong>: the maps on trip plans and our contact page load their images from its tile servers, which see your IP address like
            any website you load something from.
          </li>
          <li>
            <strong>Google Analytics and Microsoft Clarity</strong>: only if you accept analytics cookies.
          </li>
          <li>
            <strong>Hotels, transport and activity operators</strong>: when you ask us to book a trip, we pass them the details
            they need (such as names and dates) to make the booking.
          </li>
          <li>
            <strong>Authorities</strong>, when the law requires it.
          </li>
        </ul>
        <p>If you contact us on WhatsApp, WhatsApp&apos;s own privacy policy also applies to that conversation.</p>
      </>
    ),
  },
  {
    id: "transfers",
    title: "Is my data sent outside India?",
    body: (
      <p>
        Yes. Our database and the code that runs the site are in Mumbai, India. The AI, search, email, bot-check, rate-limit,
        analytics and map services listed above are run by companies based mainly in the United States, and may process data
        there or in other countries where they operate. The DPDP Act allows this except to countries the Government of India
        restricts. For visitors from the EU and UK, we rely on our providers&apos; standard contractual clauses or adequacy
        decisions.
      </p>
    ),
  },
  {
    id: "retention",
    title: "How long do we keep it?",
    body: (
      <ul>
        <li>Your account, saved trips, reviews and stories: until you delete them or your account.</li>
        <li>
          Enquiries and quote requests: we keep them as business records. If you delete your account they are unlinked from it
          straight away. 24 months after you send one, we anonymise it: your name, email, phone number and message are
          removed.
        </li>
        <li>Hashed IP addresses and browser types: 90 days.</li>
        <li>Search records: 13 months.</li>
        <li>Rate-limit counters: 1 day.</li>
        <li>
          Database backups: at most 7 days, then they are overwritten.
        </li>
      </ul>
    ),
  },
  {
    id: "your-rights",
    title: "What are my rights?",
    body: (
      <>
        <p>Under the DPDP Act you can:</p>
        <ul>
          <li>get a summary of the personal data we hold about you and who we&apos;ve shared it with;</li>
          <li>have it corrected, completed, updated or erased;</li>
          <li>withdraw your consent at any time (this doesn&apos;t affect what we did before);</li>
          <li>nominate someone to use these rights for you if you die or can&apos;t act yourself;</li>
          <li>have a grievance dealt with by our grievance officer, and then complain to the Data Protection Board of India.</li>
        </ul>
        <p>
          If you are in the EU or UK, the GDPR also gives you the right to restrict or object to how we use your data, to get
          it in a portable format, and to complain to your local data protection authority.
        </p>
        <p>
          <strong>How:</strong> signed in, go to{" "}
          <Link href={routes.account} className={a}>
            your account
          </Link>{" "}
          to download everything linked to it or delete your account. For anything else, contact our grievance officer{" "}
          <ReachGrievanceOfficer />. We reply within a reasonable time, and no later than 90 days, as the DPDP Rules 2025
          require.
          We may ask you to confirm it&apos;s you before we act.
        </p>
      </>
    ),
  },
  {
    id: "children",
    title: "Can children use the site?",
    body: (
      <p>
        You need to be 18 or older to create an account, post a review or story, or send an enquiry. We don&apos;t knowingly
        collect personal data from children. If you think a child has given us their data, tell our grievance officer and we
        will delete it. A parent or guardian can send an enquiry for a family trip.
      </p>
    ),
  },
  {
    id: "security",
    title: "How do we protect it?",
    body: (
      <>
        <ul>
          <li>Everything is sent over HTTPS.</li>
          <li>Database rules let you see only your own private data, and our staff see only what their role needs.</li>
          <li>We store hashes, not IP addresses, and remove location data from photos.</li>
          <li>Secret keys stay on our servers and are never sent to your browser.</li>
        </ul>
        <p>
          If a breach affects your personal data, we will tell you and the Data Protection Board of India as the law requires.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Will this policy change?",
    body: (
      <p>
        If we change it, we&apos;ll update the date at the top of this page. If a change affects how we use data you&apos;ve
        already given us, we&apos;ll ask for your consent again where the law requires it.
      </p>
    ),
  },
];

export default function PrivacyPolicyPage() {
  return (
    <PolicyPage
      crumbs={[{ name: page.label, href: page.path }]}
      eyebrow="Legal"
      title={page.title}
      updated={page.updated}
      review={page.review}
      intro={
        <p>
          This policy explains what personal data Andaman Chalo collects when you use this website, why, who else sees it, how
          long we keep it and your rights. It is written for India&apos;s Digital Personal Data Protection Act 2023 and also
          covers visitors from the EU and UK.
        </p>
      }
      sections={sections}
    />
  );
}
