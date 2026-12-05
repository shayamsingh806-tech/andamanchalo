import { CookieConsent } from "@/components/consent/cookie-consent";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { SkipLink } from "./skip-link";
import { WhatsAppFab } from "./whatsapp-fab";

/** Public page chrome shared by the (site), (account) and (auth) groups and the 404 page. */
export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SkipLink />
      {/* First after the skip link, so keyboard users meet the banner early. */}
      <CookieConsent />
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <SiteFooter />
      <WhatsAppFab />
    </>
  );
}
