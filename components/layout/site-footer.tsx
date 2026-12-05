import Link from "next/link";
import { cacheLife } from "next/cache";
import { CookieSettingsButton } from "@/components/consent/cookie-settings-button";
import { business, footerNav, site } from "@/lib/site";
import { Logo } from "./logo";
import { VerifiedValue } from "./todo-chip";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t bg-sand">
      <div className="container-page grid gap-10 py-12 lg:grid-cols-[1.2fr_2fr]">
        <div className="space-y-4">
          <Logo />
          <p className="max-w-sm text-sm text-muted-foreground">{site.tagline}.</p>
          <address className="space-y-1 text-sm text-muted-foreground not-italic">
            <p>
              <VerifiedValue value={business.legalName} />
            </p>
            <p>
              <VerifiedValue value={business.address} />
            </p>
            <p>
              <VerifiedValue value={business.email}>
                <a href={`mailto:${business.email}`} className="underline-offset-4 hover:underline">
                  {business.email}
                </a>
              </VerifiedValue>
            </p>
            <p>
              <VerifiedValue value={business.phone}>
                <a href={`tel:${business.phone.replace(/\s/g, "")}`} className="underline-offset-4 hover:underline">
                  {business.phone}
                </a>
              </VerifiedValue>
            </p>
          </address>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {footerNav.map((section) => (
            <div key={section.title}>
              <h2 className="mb-3 text-sm font-semibold text-ink">{section.title}</h2>
              <ul className="space-y-2">
                {section.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-sm text-muted-foreground hover:text-ink hover:underline">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="border-t">
        <div className="container-page flex flex-col gap-2 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            © <CurrentYear /> {site.name}. All rights reserved.
          </p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {business.tourismRegistration !== null ? (
              <VerifiedValue value={business.tourismRegistration}>Tourism registration: {business.tourismRegistration}</VerifiedValue>
            ) : null}
            <CookieSettingsButton variant="link" />
          </p>
        </div>
      </div>
    </footer>
  );
}

/** Cached so the static shell can include it (reading the clock is otherwise request-time). */
async function CurrentYear() {
  "use cache";
  cacheLife("days");
  return <>{new Date().getFullYear()}</>;
}
