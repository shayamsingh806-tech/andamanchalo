import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MyTripsList, type TripListItem } from "@/components/itinerary/my-trips-list";
import { LoadingBlock } from "@/components/ui/loading";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My trips" };

export default function MyTripsPage() {
  return (
    <div className="container-page max-w-3xl py-12">
      <p className="text-sm">
        <Link href={routes.account} className="text-lagoon-700 hover:underline">
          My account
        </Link>
      </p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">My trips</h1>
        <Link href={routes.itineraryBuilder} className="inline-flex h-10 items-center rounded-lg bg-lagoon px-4 font-semibold text-white hover:bg-lagoon-700">
          Plan a new trip
        </Link>
      </div>
      <Suspense fallback={<LoadingBlock className="mt-6 h-40 w-full" />}>
        <Trips />
      </Suspense>
    </div>
  );
}

async function Trips() {
  await requireUser(routes.myTrips);
  const supabase = await getServerSupabase();
  const { data, error } = await supabase!
    .from("trips")
    .select("id, title, inputs, updated_at, share_id")
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load trips: ${error.message}`);

  const trips: TripListItem[] = data.map((t) => {
    const days = (t.inputs as { days?: unknown } | null)?.days;
    return {
      id: t.id,
      title: t.title,
      days: typeof days === "number" ? days : null,
      updated: formatDate(t.updated_at),
      shareId: t.share_id,
    };
  });

  if (trips.length === 0) {
    return (
      <p className="mt-6 rounded-xl border p-6 text-muted-foreground">
        You haven&apos;t saved a trip yet.{" "}
        <Link href={routes.itineraryBuilder} className="font-semibold text-lagoon-700 hover:underline">
          Plan one in the itinerary builder
        </Link>{" "}
        and press Save.
      </p>
    );
  }
  return (
    <div className="mt-6">
      <MyTripsList trips={trips} />
    </div>
  );
}
