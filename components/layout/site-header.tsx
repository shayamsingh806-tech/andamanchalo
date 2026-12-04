import Link from "next/link";
import { SearchIcon } from "lucide-react";
import { routes } from "@/lib/routes";
import { AccountMenu } from "./account-menu";
import { SearchBox } from "@/components/search/search-box";
import { Logo } from "./logo";
import { MegaMenu } from "./mega-menu";
import { MobileNav } from "./mobile-nav";

/** Static header: no request data, so every public page can prerender. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="container-page flex h-16 items-center gap-2 lg:gap-4">
        <MobileNav />
        <Logo className="shrink-0" />
        <MegaMenu className="hidden lg:flex" />
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {/* Full search box where there's room; an icon link between lg and xl, where the menu needs the space. */}
          <SearchBox className="hidden w-64 md:block lg:hidden xl:block xl:w-72" />
          <Link
            href={routes.search}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-ink hover:bg-muted md:hidden lg:inline-flex xl:hidden"
            aria-label="Search"
          >
            <SearchIcon className="size-5" aria-hidden="true" />
          </Link>
          <Link
            href={routes.itineraryBuilder}
            className="hidden h-10 shrink-0 items-center rounded-lg bg-primary px-4 text-sm font-semibold whitespace-nowrap text-primary-foreground hover:bg-lagoon-700 lg:inline-flex"
          >
            Plan my trip
          </Link>
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
