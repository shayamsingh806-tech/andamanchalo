import type { Metadata } from "next";
import Link from "next/link";
import { CookieSettingsButton } from "@/components/consent/cookie-settings-button";
import { PolicyPage, type PolicySection } from "@/components/trust/policy-page";
import { CONSENT_COOKIE, CONSENT_MAX_AGE_DAYS } from "@/lib/consent/consent";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";
import { TRUST_PAGES } from "@/lib/trust/pages";

/*
 * /cookie-policy (spec §10): every cookie and piece of browser storage the
 * site uses. Essential items are what the code sets (Supabase sign-in
 * cookies, the consent cookie, two localStorage keys); analytics cookies
 * are set by Google and Microsoft and only after "Accept"
 * (components/consent). Add a row here whenever you add storage.
 * Draft for legal review (TRUST_PAGES.cookies.review).
 */

export const ensureStatic = "navigation";

const page = TRUST_PAGES.cookies;

export const metadata: Metadata = pageMetadata({
  title: page.title,
  description: page.description,
  path: page.path,
});

const a = "text-lagoon-700 underline underline-offset-2";

function StorageTable({ caption, rows }: { caption: string; rows: [name: string, purpose: string, lasts: string][] }) {
  return (
    <div className="overflow-x-auto">
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">What it does</th>
            <th scope="col">How long</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, purpose, lasts]) => (
            <tr key={name}>
              <td>
                <code>{name}</code>
              </td>
              <td>{purpose}</td>
              <td>{lasts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const sections: PolicySection[] = [
  {
    id: "essential",
    title: "Which cookies are always on?",
    body: (
      <>
        <p>These are needed for the site to work, so they don&apos;t need your consent. None of them track you across other sites.</p>
        <StorageTable
          caption="Essential cookies"
          rows={[
            [
              "sb-…-auth-token",
              "Keeps you signed in. Only set when you sign in; removed when you sign out.",
              "Up to 400 days, renewed while you use the site",
            ],
            ["sb-…-auth-token-code-verifier", "Completes a sign-in securely. Only set while you sign in.", "Until sign-in finishes"],
            [CONSENT_COOKIE, "Remembers whether you accepted or rejected analytics cookies.", `${CONSENT_MAX_AGE_DAYS} days`],
          ]}
        />
      </>
    ),
  },
  {
    id: "on-your-device",
    title: "What do we store on your device?",
    body: (
      <>
        <p>These stay in your browser and are never sent to us unless you choose to save or send something.</p>
        <StorageTable
          caption="Browser storage"
          rows={[
            ["andaman-chalo:recent-searches", "Your last few searches, so you can repeat them.", "Until you clear your browser data"],
            ["andaman-chalo:itinerary-draft:v1", "The trip you're planning, so it isn't lost if you leave the page.", "Until you clear your browser data"],
          ]}
        />
        <p>
          When a form shows a &ldquo;verify you are human&rdquo; check, it is run by Cloudflare Turnstile in a frame from
          Cloudflare&apos;s own site, under Cloudflare&apos;s privacy policy.
        </p>
      </>
    ),
  },
  {
    id: "analytics",
    title: "Which cookies are optional?",
    body: (
      <>
        <p>
          Only analytics cookies, which tell us which pages are useful and where people get stuck. They are set only if you
          click &ldquo;Accept&rdquo;; if you reject them or don&apos;t choose, the analytics scripts are not loaded at all.
        </p>
        <StorageTable
          caption="Analytics cookies (only with your consent)"
          rows={[
            ["_ga, _ga_…", "Google Analytics: counts visits and tells one visitor from another.", "Up to 2 years (set by Google)"],
            ["_clck, _clsk", "Microsoft Clarity: shows how pages are used (clicks and scrolling).", "Up to 1 year (set by Microsoft)"],
          ]}
        />
        <p>
          Google Analytics runs with IP addresses not stored and ad features off. Clarity masks the text you type before
          anything is recorded. Google and Microsoft act as our processors for this data.
        </p>
      </>
    ),
  },
  {
    id: "your-choice",
    title: "How do I change my choice?",
    body: (
      <>
        <p>
          Change it at any time with the button below or the &ldquo;Cookie settings&rdquo; link at the bottom of every page.
          Rejecting after accepting stops analytics from loading and removes the analytics cookies we can reach. If your
          browser sends a Global Privacy Control signal, we treat it as a &ldquo;Reject&rdquo;.
        </p>
        <p>
          <CookieSettingsButton />
        </p>
        <p>
          You can also block or delete cookies in your browser settings; if you block the sign-in cookies, you won&apos;t be
          able to sign in. How we use personal data in general is in our{" "}
          <Link href={routes.privacy} className={a}>
            privacy policy
          </Link>
          .
        </p>
      </>
    ),
  },
];

export default function CookiePolicyPage() {
  return (
    <PolicyPage
      crumbs={[{ name: page.label, href: page.path }]}
      eyebrow="Legal"
      title={page.title}
      updated={page.updated}
      review={page.review}
      intro={
        <p>
          This page lists the cookies and browser storage Andaman Chalo uses, what each one does and how long it lasts. We use
          as few as we can, and nothing optional loads until you say yes.
        </p>
      }
      sections={sections}
    />
  );
}
