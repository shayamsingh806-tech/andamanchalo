"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDownIcon, MenuIcon } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { mainNav, site } from "@/lib/site";
import { routes } from "@/lib/routes";
import { SearchBox } from "@/components/search/search-box";

/**
 * Slide-out navigation for small screens. Closes itself when a link in it is
 * followed or a search starts. It deliberately doesn't read the pathname:
 * that would make the site header wait for URL data on routes with unknown
 * params (such as shared trips) instead of being part of the static shell.
 */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-ink hover:bg-muted lg:hidden"
        aria-label="Open menu"
      >
        <MenuIcon className="size-6" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent
        side="left"
        className="w-[88vw] max-w-sm gap-0 overflow-y-auto p-0"
        // Focus the panel, not the search box, so phones don't pop the keyboard open.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <SheetHeader className="border-b px-4 py-3">
          <SheetTitle className="font-heading text-lg">{site.name}</SheetTitle>
          <SheetDescription className="sr-only">Site navigation</SheetDescription>
        </SheetHeader>
        <div className="border-b p-4">
          <SearchBox id="mobile-search" landmarkLabel="Search from the menu" onNavigate={close} />
        </div>
        <nav
          aria-label="Main"
          className="flex-1 p-2"
          onClick={(event) => {
            if ((event.target as Element).closest("a[href]")) close();
          }}
        >
          <ul className="grid gap-1">
            {mainNav.map((item) =>
              "href" in item ? (
                <li key={item.label}>
                  <Link href={item.href} className="flex min-h-11 items-center rounded-lg px-3 font-medium hover:bg-muted">
                    {item.label}
                  </Link>
                </li>
              ) : (
                <li key={item.label}>
                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-lg px-3 font-medium hover:bg-muted [&::-webkit-details-marker]:hidden">
                      {item.label}
                      <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
                    </summary>
                    <div className="grid gap-3 pt-1 pb-2 pl-3">
                      {item.sections.map((section) => (
                        <div key={section.title}>
                          <p className="px-3 py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                            {section.title}
                          </p>
                          <ul>
                            {section.links.map((link) => (
                              <li key={link.href}>
                                <Link
                                  href={link.href}
                                  className="flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-muted"
                                >
                                  {link.label}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                      {item.footer ? (
                        <Link
                          href={item.footer.href}
                          className="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-lagoon-700 hover:bg-muted"
                        >
                          {item.footer.label} →
                        </Link>
                      ) : null}
                    </div>
                  </details>
                </li>
              ),
            )}
          </ul>
        </nav>
        <div className="border-t p-4">
          <Link
            href={routes.itineraryBuilder}
            onClick={close}
            className="flex h-11 w-full items-center justify-center rounded-lg bg-primary font-medium text-primary-foreground hover:bg-lagoon-700"
          >
            Plan my trip
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
