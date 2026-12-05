import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { Logo } from "@/components/layout/logo";
import { LoadingBlock } from "@/components/ui/loading";
import { navFor } from "@/lib/admin/nav";
import { getUserRoles, requireRole } from "@/lib/auth/session";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s | Admin" },
  robots: { index: false, follow: false },
};

/**
 * Admin shell. Every child page is gated to staff (editor, moderator, admin)
 * here, and each page checks its own roles again; the sidebar shows only
 * the sections the user's roles can open.
 */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-dvh flex-col bg-muted/40">
      <header className="border-b bg-white">
        <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="rounded-md bg-ink px-2 py-0.5 text-xs font-semibold text-white">Admin</span>
          </div>
          <Link href={routes.home} className="text-sm font-medium text-lagoon-700 hover:underline">
            View site
          </Link>
        </div>
      </header>
      <div className="flex flex-1 flex-col lg:flex-row">
        <aside className="border-b bg-white px-3 py-4 lg:w-56 lg:shrink-0 lg:border-r lg:border-b-0">
          <Suspense fallback={<LoadingBlock className="h-64 w-full" />}>
            <Sidebar />
          </Suspense>
        </aside>
        <main id="main" className="min-w-0 flex-1 px-4 py-8 sm:px-6">
          <Suspense fallback={<LoadingBlock className="h-40 w-full" />}>
            <StaffOnly>{children}</StaffOnly>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

async function Sidebar() {
  const roles = await getUserRoles();
  const groups = navFor(roles);
  if (!groups.length) return null;
  return (
    <details className="group lg:open" open>
      <summary className="cursor-pointer px-2 text-sm font-semibold lg:hidden">Menu</summary>
      <div className="mt-3 lg:mt-0">
        <AdminNav groups={groups} />
      </div>
    </details>
  );
}

async function StaffOnly({ children }: { children: React.ReactNode }) {
  await requireRole(["editor", "moderator"]);
  return <>{children}</>;
}
