import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/layout/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { requireRole } from "@/lib/auth/session";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s | Admin" },
  robots: { index: false, follow: false },
};

/** Admin shell. Every child page is gated to staff (editor, moderator, admin). */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-dvh flex-col bg-muted/40">
      <header className="border-b bg-white">
        <div className="container-page flex h-14 items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="rounded-md bg-ink px-2 py-0.5 text-xs font-semibold text-white">Admin</span>
          </div>
          <Link href={routes.home} className="text-sm font-medium text-lagoon-700 hover:underline">
            View site
          </Link>
        </div>
      </header>
      <main id="main" className="container-page flex-1 py-8">
        <Suspense fallback={<Skeleton className="h-40 w-full" />}>
          <StaffOnly>{children}</StaffOnly>
        </Suspense>
      </main>
    </div>
  );
}

async function StaffOnly({ children }: { children: React.ReactNode }) {
  await requireRole(["editor", "moderator"]);
  return <>{children}</>;
}
