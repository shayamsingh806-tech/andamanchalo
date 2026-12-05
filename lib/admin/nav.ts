import type { AppRole } from "@/lib/auth/session";
import { routes } from "@/lib/routes";
import { CONTENT_TYPE_INFO, CONTENT_TYPES } from "./entities";

/*
 * Admin navigation, filtered by role. The same role lists guard the pages
 * (requireRole) and the database (RLS), so hiding a link is a convenience,
 * not the control.
 */

export type StaffRole = Exclude<AppRole, "user">;

export interface AdminNavItem {
  href: string;
  label: string;
  /** Roles that see the link (admins always do). */
  roles: readonly StaffRole[];
}

export interface AdminNavGroup {
  title: string;
  items: AdminNavItem[];
}

const EDITOR = ["editor"] as const;
const ADMIN = [] as const;

export const ADMIN_NAV: AdminNavGroup[] = [
  { title: "Overview", items: [{ href: routes.admin, label: "Dashboard", roles: ["editor", "moderator"] }] },
  {
    title: "Content",
    items: [
      ...CONTENT_TYPES.map((t) => ({ href: routes.adminContent(t), label: CONTENT_TYPE_INFO[t].plural, roles: EDITOR })),
      { href: routes.adminFaqs, label: "FAQs", roles: EDITOR },
    ],
  },
  {
    title: "Quality",
    items: [
      { href: routes.adminStale, label: "Stale content", roles: EDITOR },
      { href: routes.adminRedirects, label: "Redirects", roles: EDITOR },
      { href: routes.adminInsights, label: "Search insights", roles: EDITOR },
      { href: routes.moderation, label: "Moderation", roles: ["moderator", "editor"] },
    ],
  },
  {
    title: "Business",
    items: [
      { href: routes.adminLeads, label: "Leads", roles: ADMIN },
      { href: routes.adminSettings, label: "Settings", roles: ADMIN },
      { href: routes.adminTeam, label: "Team", roles: ADMIN },
      { href: routes.adminPartners, label: "Licences & partners", roles: ADMIN },
    ],
  },
];

export const canSee = (item: { roles: readonly StaffRole[] }, roles: readonly AppRole[]) =>
  roles.includes("admin") || item.roles.some((r) => roles.includes(r));

/** The navigation a user with these roles sees (empty groups dropped). */
export function navFor(roles: readonly AppRole[]): AdminNavGroup[] {
  return ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => canSee(i, roles)) })).filter((g) => g.items.length);
}
