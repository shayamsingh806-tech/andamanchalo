"use client";

import { OPEN_CONSENT_EVENT } from "./events";

/**
 * Reopens the cookie banner so visitors can change their choice (footer
 * link and cookie policy). Styled as a link when `variant="link"`.
 */
export function CookieSettingsButton({ variant = "button", className }: { variant?: "button" | "link"; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))}
      className={
        className ??
        (variant === "link"
          ? "underline-offset-4 hover:underline"
          : "inline-flex h-10 items-center rounded-lg border bg-white px-4 text-sm font-semibold hover:bg-muted")
      }
    >
      Cookie settings
    </button>
  );
}
