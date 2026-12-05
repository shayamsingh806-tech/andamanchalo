import type { Metadata } from "next";
import Link from "next/link";
import { SearchBox } from "@/components/search/search-box";
import { routes } from "@/lib/routes";
import { NOT_FOUND_METADATA } from "@/lib/seo/metadata";

export const metadata: Metadata = NOT_FOUND_METADATA;

/*
 * Rendered inside the layout of whichever route called notFound(): the site
 * shell for public pages (every unmatched URL reaches the (site) catch-all),
 * the admin or account layout elsewhere. So no header or footer here.
 */
export default function NotFound() {
  return (
    <div className="container-page max-w-2xl py-20">
      <p className="text-sm font-semibold text-coral-700">404</p>
      <h1 className="mt-2 text-3xl font-bold">We couldn&apos;t find that page</h1>
      <p className="mt-3 text-muted-foreground">It may have moved, or the link may be wrong. Try searching instead:</p>
      <SearchBox id="not-found-search" landmarkLabel="Search instead" className="mt-6" />
      <p className="mt-6">
        <Link href={routes.home} className="font-semibold text-lagoon-700 hover:underline">
          Go to the home page
        </Link>
      </p>
    </div>
  );
}
