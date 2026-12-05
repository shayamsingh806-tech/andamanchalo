/*
 * Cookie consent (spec §10): the visitor's choice about optional analytics,
 * stored in one first-party cookie. Essential storage (sign-in, this
 * cookie, on-device drafts) needs no consent; analytics loads only after
 * "Accept" (components/consent). Pure functions: shared by the banner, the
 * analytics loader, the cookie policy and the tests.
 */

export const CONSENT_COOKIE = "ac_consent";
/** How long a choice is remembered before we ask again. */
export const CONSENT_MAX_AGE_DAYS = 180;
/** Bump when the optional cookies change in a way visitors must agree to again. */
export const CONSENT_VERSION = 1;

export interface ConsentChoice {
  analytics: boolean;
  /** When the choice was made (Unix seconds). */
  at: number;
  version: number;
}

/** Cookie value: "v1.a1.1765000000" (version, analytics yes/no, time). */
export function serializeConsent(choice: ConsentChoice): string {
  return `v${choice.version}.a${choice.analytics ? 1 : 0}.${Math.floor(choice.at)}`;
}

/** A well-formed choice for the current consent version, without checking its age. */
export function decodeConsent(value: string | null | undefined): ConsentChoice | null {
  const match = /^v(\d+)\.a([01])\.(\d{9,11})$/.exec(value ?? "");
  if (!match) return null;
  const version = Number(match[1]);
  if (version !== CONSENT_VERSION) return null;
  return { version, analytics: match[2] === "1", at: Number(match[3]) };
}

/**
 * The stored choice, or null when there is none we can trust: missing,
 * malformed, from an older consent version, or older than the max age.
 */
export function parseConsent(value: string | null | undefined, nowSeconds: number): ConsentChoice | null {
  const choice = decodeConsent(value);
  if (!choice) return null;
  if (choice.at > nowSeconds + 300 || nowSeconds - choice.at > CONSENT_MAX_AGE_DAYS * 86_400) return null;
  return choice;
}

/** Read the consent cookie out of a document.cookie string. */
export function readConsentCookie(cookieHeader: string, nowSeconds: number): ConsentChoice | null {
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === CONSENT_COOKIE) return parseConsent(decodeURIComponent(rest.join("=")), nowSeconds);
  }
  return null;
}

/** The Set-Cookie string for document.cookie (first-party, Lax, Secure on https). */
export function consentCookieString(choice: ConsentChoice, secure: boolean): string {
  return [
    `${CONSENT_COOKIE}=${serializeConsent(choice)}`,
    "Path=/",
    `Max-Age=${CONSENT_MAX_AGE_DAYS * 86_400}`,
    "SameSite=Lax",
    secure ? "Secure" : null,
  ]
    .filter(Boolean)
    .join("; ");
}
