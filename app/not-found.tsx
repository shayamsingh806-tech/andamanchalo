import type { Metadata } from "next";
import Link from "next/link";
import { HeaderSearch } from "@/components/layout/header-search";
import { SiteShell } from "@/components/layout/site-shell";
import { routes } from "@/lib/routes";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <SiteShell>
      <div className="container-page max-w-2xl py-20">
        <p className="text-sm font-semibold text-coral">404</p>
        <h1 className="mt-2 text-3xl font-bold">We couldn&apos;t find that page</h1>
        <p className="mt-3 text-muted-foreground">
          It may have moved, or the link may be wrong. Try searching instead:
        </p>
        <HeaderSearch id="not-found-search" className="mt-6" />
        <p className="mt-6">
          <Link href={routes.home} className="font-semibold text-lagoon-700 hover:underline">
            Go to the home page
          </Link>
        </p>
      </div>
    </SiteShell>
  );
}
