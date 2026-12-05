"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AdminNavGroup } from "@/lib/admin/nav";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

/** Sidebar links for the signed-in staff member's roles; marks the current section. */
export function AdminNav({ groups }: { groups: AdminNavGroup[] }) {
  const pathname = usePathname();
  const isCurrent = (href: string) => (href === routes.admin ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
  return (
    <nav aria-label="Admin" className="space-y-5 text-sm">
      {groups.map((g) => (
        <div key={g.title}>
          <p className="px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.title}</p>
          <ul className="mt-1 space-y-0.5">
            {g.items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isCurrent(item.href) ? "page" : undefined}
                  className={cn(
                    "block rounded-md px-2 py-1.5 hover:bg-muted",
                    isCurrent(item.href) && "bg-lagoon-50 font-semibold text-lagoon-700",
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
