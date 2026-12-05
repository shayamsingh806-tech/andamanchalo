import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getUserRoles } from "@/lib/auth/session";
import { getQueueCounts } from "@/lib/moderation/queue";
import { routes } from "@/lib/routes";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

/** Admin home. The CMS, leads and settings arrive in Phase 6. */
export default function AdminHome() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold">Admin dashboard</h1>
      <Suspense>
        <Dashboard />
      </Suspense>
    </div>
  );
}

async function Dashboard() {
  const roles = await getUserRoles();
  const supabase = (await getServerSupabase())!;
  const counts = await getQueueCounts(supabase);
  const waiting = counts.reviews + counts.stories + counts.reports;
  return (
    <>
      <Link href={routes.moderation} className="mt-6 block rounded-xl border bg-white p-5 hover:border-lagoon">
        <p className="font-semibold">Moderation queue</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {waiting === 0
            ? "Nothing waiting."
            : `${counts.reviews} ${counts.reviews === 1 ? "review" : "reviews"} and ${counts.stories} ${counts.stories === 1 ? "story" : "stories"} waiting, ${counts.reports} open ${counts.reports === 1 ? "report" : "reports"}.`}
        </p>
      </Link>
      <p className="mt-6 text-sm text-muted-foreground">
        Content management, leads and settings arrive in a later phase. Your roles: {roles.join(", ") || "none"}
      </p>
    </>
  );
}
