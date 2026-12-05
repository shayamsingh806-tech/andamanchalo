import type { AppRole } from "@/lib/auth/session";

/* Staff roles and what each one can do, for the team screen. */

export const STAFF_ROLES = ["admin", "editor", "moderator"] as const;
export type StaffRoleName = (typeof STAFF_ROLES)[number];

export const ROLE_INFO: Record<StaffRoleName, { label: string; can: string }> = {
  admin: { label: "Admin", can: "Everything, including leads, settings and the team." },
  editor: { label: "Editor", can: "Content, FAQs, redirects, stale content, search insights and moderation." },
  moderator: { label: "Moderator", can: "The moderation queues: reviews, stories and reports." },
};

export interface TeamMember {
  userId: string;
  email: string;
  displayName: string | null;
  roles: AppRole[];
}
