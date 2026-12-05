import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CustomiseTripButton } from "@/components/itinerary/customise-trip-button";
import { TripSummary } from "@/components/itinerary/trip-summary";
import { TripView } from "@/components/itinerary/trip-view";
import { LoadingBlock } from "@/components/ui/loading";
import { getPlannerCatalog } from "@/lib/itinerary/catalog.server";
import { scheduleTrip } from "@/lib/itinerary/engine";
import { tripInputsSchema, tripPlanSchema } from "@/lib/itinerary/schema";
import { inputsLines } from "@/lib/itinerary/share";
import { getStaticSupabase } from "@/lib/supabase/static";

/*
 * /trip/<shareId>: a trip someone shared. Readable only with the exact share
 * token (get_shared_trip RPC); never indexed, never cached, so turning
 * sharing off takes effect at once.
 */

export const metadata: Metadata = {
  title: "A shared trip plan",
  description: "A day-by-day Andaman trip plan shared with you. Open it in the itinerary builder to make it your own.",
  robots: { index: false, follow: false },
};

const SHARE_ID = /^[A-Za-z0-9_-]{16}$/;

export default function SharedTripPage({ params }: { params: Promise<{ shareId: string }> }) {
  return (
    <div className="container-page py-8">
      <Suspense fallback={<LoadingBlock className="h-96 w-full rounded-2xl" />}>
        <SharedTrip params={params} />
      </Suspense>
    </div>
  );
}

async function SharedTrip({ params }: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await params;
  if (!SHARE_ID.test(shareId)) notFound();
  const supabase = getStaticSupabase();
  if (!supabase) notFound();
  const { data, error } = await supabase.rpc("get_shared_trip", { p_share_id: shareId });
  if (error) throw new Error(`Could not load the shared trip: ${error.message}`);
  const row = data as { title?: unknown; inputs?: unknown; plan?: unknown } | null;
  const inputs = tripInputsSchema.safeParse(row?.inputs);
  const plan = tripPlanSchema.safeParse(row?.plan);
  if (!row || !inputs.success || !plan.success) notFound();

  const catalog = await getPlannerCatalog();
  const scheduled = scheduleTrip(plan.data, inputs.data, catalog);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-4">
        <header className="space-y-3 rounded-2xl border bg-white p-4">
          <p className="text-sm font-semibold tracking-wide text-lagoon-700 uppercase">Shared trip</p>
          <h1 className="text-3xl font-extrabold">{plan.data.title}</h1>
          {plan.data.summary ? <p className="text-ink/80">{plan.data.summary}</p> : null}
          <ul className="text-sm text-muted-foreground">
            {inputsLines(inputs.data, catalog).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <CustomiseTripButton inputs={inputs.data} plan={plan.data} />
          <p className="text-xs text-muted-foreground">
            Times are planning estimates. Check opening hours and ferry timings before you travel.
          </p>
        </header>
        <TripView plan={plan.data} inputs={inputs.data} catalog={catalog} scheduled={scheduled} />
      </div>
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <TripSummary scheduled={scheduled} dayCount={plan.data.days.length} />
      </aside>
    </div>
  );
}
