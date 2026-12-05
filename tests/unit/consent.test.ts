import { describe, expect, it } from "vitest";
import {
  CONSENT_COOKIE,
  CONSENT_MAX_AGE_DAYS,
  CONSENT_VERSION,
  consentCookieString,
  decodeConsent,
  parseConsent,
  readConsentCookie,
  serializeConsent,
} from "@/lib/consent/consent";

const NOW = 1_796_000_000;
const DAY = 86_400;
const accepted = { analytics: true, at: NOW, version: CONSENT_VERSION };

describe("consent cookie value", () => {
  it("round-trips a choice", () => {
    expect(serializeConsent(accepted)).toBe(`v${CONSENT_VERSION}.a1.${NOW}`);
    expect(decodeConsent(serializeConsent(accepted))).toEqual(accepted);
    expect(decodeConsent(serializeConsent({ ...accepted, analytics: false }))).toEqual({ ...accepted, analytics: false });
  });

  it("rejects missing, malformed and old-version values", () => {
    for (const value of [null, undefined, "", "yes", "v1.a2.1796000000", "v1.a1.abc", "v1.a1.1796000000;x", "a1.v1.1796000000"]) {
      expect(decodeConsent(value)).toBeNull();
    }
    expect(decodeConsent(`v${CONSENT_VERSION + 1}.a1.${NOW}`)).toBeNull();
  });
});

describe("parseConsent", () => {
  it("trusts a choice until it is older than the max age", () => {
    const value = serializeConsent(accepted);
    expect(parseConsent(value, NOW + (CONSENT_MAX_AGE_DAYS - 1) * DAY)).toEqual(accepted);
    expect(parseConsent(value, NOW + (CONSENT_MAX_AGE_DAYS + 1) * DAY)).toBeNull();
  });

  it("ignores a choice dated in the future (beyond small clock skew)", () => {
    expect(parseConsent(serializeConsent({ ...accepted, at: NOW + 60 }), NOW)).not.toBeNull();
    expect(parseConsent(serializeConsent({ ...accepted, at: NOW + 3600 }), NOW)).toBeNull();
  });
});

describe("readConsentCookie", () => {
  it("finds our cookie among others", () => {
    const header = `sb-x-auth-token=abc; ${CONSENT_COOKIE}=${serializeConsent(accepted)}; other=1`;
    expect(readConsentCookie(header, NOW)).toEqual(accepted);
  });

  it("returns null when there is no choice", () => {
    expect(readConsentCookie("", NOW)).toBeNull();
    expect(readConsentCookie("other=1; ac_consent_old=v1.a1.1796000000", NOW)).toBeNull();
  });
});

describe("consentCookieString", () => {
  it("is first-party, Lax and lasts the max age", () => {
    const parts = consentCookieString(accepted, false).split("; ");
    expect(parts).toEqual([`${CONSENT_COOKIE}=${serializeConsent(accepted)}`, "Path=/", `Max-Age=${CONSENT_MAX_AGE_DAYS * DAY}`, "SameSite=Lax"]);
  });

  it("adds Secure on https", () => {
    expect(consentCookieString(accepted, true).endsWith("; Secure")).toBe(true);
  });
});
