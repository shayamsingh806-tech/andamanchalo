"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CONSENT_VERSION, consentCookieString, decodeConsent, readConsentCookie, serializeConsent } from "@/lib/consent/consent";
import { routes } from "@/lib/routes";
import { CONSENT_CHANGED_EVENT, OPEN_CONSENT_EVENT } from "./events";
import { analyticsLoaded, clearAnalyticsCookies, loadClarity, loadGa4 } from "./load-analytics";

/*
 * Cookie banner and analytics gate (spec §10: "analytics only loads after
 * consent").
 *
 * - Nothing optional loads until the visitor clicks "Accept analytics".
 * - "Accept" and "Reject" are equal buttons; closing without choosing loads
 *   nothing. A Global Privacy Control signal counts as "Reject" and the
 *   banner isn't shown.
 * - With no analytics IDs configured there is nothing to ask, so no banner.
 * - "Cookie settings" (footer, cookie policy) reopens it; changing to
 *   "Reject" deletes the analytics cookies and reloads to unload the scripts.
 *
 * Rendered first in the page chrome so keyboard users reach it right after
 * the skip link; it never takes focus on page load.
 */

const subscribe = (onChange: () => void) => {
  window.addEventListener(CONSENT_CHANGED_EVENT, onChange);
  return () => window.removeEventListener(CONSENT_CHANGED_EVENT, onChange);
};
/** The stored choice as its cookie value ("" for none, expired or malformed): a string, so React can compare snapshots. */
const storedChoice = () => {
  const choice = readConsentCookie(document.cookie, Date.now() / 1000);
  return choice ? serializeConsent(choice) : "";
};
const noop = () => () => {};
const gpcSnapshot = () => (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

export function ConsentManager({ ga4Id, clarityId }: { ga4Id: string | null; clarityId: string | null }) {
  const hasOptional = Boolean(ga4Id || clarityId);
  // null on the server and during hydration: the banner only appears in the browser.
  const stored = useSyncExternalStore(subscribe, storedChoice, () => null);
  const gpc = useSyncExternalStore(noop, gpcSnapshot, () => false);
  const choice = useMemo(() => (stored === null ? undefined : decodeConsent(stored)), [stored]);
  const [reopened, setReopened] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const banner = useRef<HTMLElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  const allowed = choice?.analytics === true && !gpc;
  const firstVisit = choice === null && !gpc && hasOptional && !dismissed;
  const open = reopened || firstVisit;

  // "Cookie settings" anywhere on the page reopens the banner and moves focus into it.
  useEffect(() => {
    const onOpen = () => {
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setReopened(true);
      requestAnimationFrame(() => heading.current?.focus());
    };
    window.addEventListener(OPEN_CONSENT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, onOpen);
  }, []);

  // Load analytics once allowed; unload (reload the page) if consent is withdrawn.
  useEffect(() => {
    if (allowed) {
      if (ga4Id) loadGa4(ga4Id);
      if (clarityId) loadClarity(clarityId);
    } else if (choice && !choice.analytics) {
      clearAnalyticsCookies();
      if (analyticsLoaded()) window.location.reload();
    }
  }, [allowed, choice, ga4Id, clarityId]);

  // WCAG 2.4.11: keep focused elements from scrolling under the fixed banner.
  useEffect(() => {
    const el = banner.current;
    if (!open || !el) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.scrollPaddingBottom = `${el.offsetHeight + 16}px`;
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.scrollPaddingBottom = "";
    };
  }, [open]);

  if (!open) return null;

  const close = () => {
    setReopened(false);
    setDismissed(true);
    returnTo.current?.focus();
  };
  const save = (analytics: boolean) => {
    document.cookie = consentCookieString(
      { analytics, at: Math.floor(Date.now() / 1000), version: CONSENT_VERSION },
      window.location.protocol === "https:",
    );
    window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT));
    close();
  };

  const current = gpc
    ? "Your browser sends a Global Privacy Control signal, so analytics stays off."
    : choice
      ? `Your current choice: analytics ${choice.analytics ? "accepted" : "rejected"}.`
      : null;
  const button =
    "inline-flex h-11 items-center justify-center rounded-lg border-2 border-lagoon-700 px-4 text-sm font-semibold text-lagoon-700 hover:bg-lagoon-50 focus-visible:outline-offset-2";

  return (
    <section
      ref={banner}
      aria-labelledby="cookie-banner-heading"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-white shadow-[0_-4px_24px_rgb(0_0_0/0.08)] sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-md sm:rounded-xl sm:border"
    >
      <div className="space-y-3 p-4 sm:p-5">
        <h2 id="cookie-banner-heading" ref={heading} tabIndex={-1} className="text-base font-semibold outline-none">
          Cookies on Andaman Chalo
        </h2>
        {hasOptional ? (
          <>
            <p className="text-sm text-ink/90">
              We use essential cookies to keep you signed in. With your OK, we&apos;d also use analytics cookies (
              {[ga4Id && "Google Analytics", clarityId && "Microsoft Clarity"].filter(Boolean).join(" and ")}) to see which
              pages help travellers. Nothing optional loads unless you accept.
            </p>
            {current ? <p className="text-sm text-muted-foreground">{current}</p> : null}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={button} onClick={() => save(true)} disabled={gpc}>
                Accept analytics
              </button>
              <button type="button" className={button} onClick={() => save(false)}>
                Reject analytics
              </button>
            </div>
          </>
        ) : (
          <p className="text-sm text-ink/90">
            We only use essential cookies at the moment, such as the one that keeps you signed in, so there&apos;s nothing to
            choose.
          </p>
        )}
        <div className="flex items-center justify-between gap-3 text-sm">
          <Link href={routes.cookies} className="font-medium text-lagoon-700 underline underline-offset-2">
            Cookie policy
          </Link>
          {reopened || !hasOptional ? (
            <button type="button" onClick={close} className="font-medium text-muted-foreground underline-offset-2 hover:underline">
              Close
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
