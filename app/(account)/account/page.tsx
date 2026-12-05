import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { signOut } from "@/lib/auth/actions";
import { STAFF_ROLES, getUserRoles, requireUser } from "@/lib/auth/session";
import { routes } from "@/lib/routes";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My account" };

/*
 * Account home: saved trips, reviews and stories. Profile editing, data
 * export and account deletion arrive in later phases.
 */
export default function AccountPage() {
  return (
    <div className="container-page max-w-3xl py-12">
      <h1 className="text-3xl font-bold">My account</h1>
      <Suspense fallback={<Skeleton className="mt-6 h-32 w-full" />}>
        <AccountSummary />
      </Suspense>
    </div>
  );
}

async function AccountSummary() {
  const user = await requireUser(routes.account);
  const supabase = await getServerSupabase();
  const [{ data: profile }, roles] = await Promise.all([
    supabase!.from("profiles").select("display_name, username").eq("id", user.id).maybeSingle(),
    getUserRoles(),
  ]);
  const isStaff = roles.some((r) => STAFF_ROLES.includes(r));

  return (
    <div className="mt-6 space-y-6">
      <div className="rounded-xl border p-6">
        <p className="text-sm text-muted-foreground">Signed in as</p>
        <p className="mt-1 text-lg font-semibold break-all text-ink">{profile?.display_name ?? user.email}</p>
        {profile?.username && <p className="text-sm text-muted-foreground">@{profile.username}</p>}
        {user.email && <p className="mt-1 text-sm break-all text-muted-foreground">{user.email}</p>}
      </div>
      <div className="rounded-xl border p-6">
        <h2 className="text-lg font-semibold">Trips</h2>
        <p className="mt-1 text-muted-foreground">
          <Link href={routes.myTrips} className="font-semibold text-lagoon-700 hover:underline">
            My trips
          </Link>{" "}
          holds the plans you&apos;ve saved, or{" "}
          <Link href={routes.itineraryBuilder} className="font-semibold text-lagoon-700 hover:underline">
            plan a new trip
          </Link>
          .
        </p>
      </div>
      <div className="rounded-xl border p-6">
        <h2 className="text-lg font-semibold">Reviews and stories</h2>
        <p className="mt-1 text-muted-foreground">
          <Link href={routes.myReviews} className="font-semibold text-lagoon-700 hover:underline">
            My reviews
          </Link>{" "}
          and{" "}
          <Link href={routes.myStories} className="font-semibold text-lagoon-700 hover:underline">
            My stories
          </Link>{" "}
          show what you&apos;ve written and whether it&apos;s published.
          {profile?.username ? (
            <>
              {" "}
              Your public profile is at{" "}
              <Link href={routes.traveller(profile.username)} className="font-semibold text-lagoon-700 hover:underline">
                {routes.traveller(profile.username)}
              </Link>
              .
            </>
          ) : null}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        {isStaff && (
          <Link href={routes.admin} className="inline-flex h-11 items-center rounded-lg border px-5 font-semibold hover:bg-muted">
            Admin panel
          </Link>
        )}
        <form action={signOut}>
          <button type="submit" className="inline-flex h-11 items-center rounded-lg border px-5 font-semibold hover:bg-muted">
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
