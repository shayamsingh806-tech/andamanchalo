"use client";

import { Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { draftFromShared, readDraft, writeDraft } from "@/lib/itinerary/draft";
import { renamePlan } from "@/lib/itinerary/edit";
import type { TripInputs, TripPlan } from "@/lib/itinerary/schema";
import { routes } from "@/lib/routes";

/** Copy a shared trip into the builder as the visitor's own draft. */
export function CustomiseTripButton({ inputs, plan }: { inputs: TripInputs; plan: TripPlan }) {
  const router = useRouter();
  return (
    <Button
      type="button"
      size="lg"
      className="px-4"
      onClick={() => {
        const existing = readDraft();
        if (existing?.plan && existing.dirty && !window.confirm("Replace the plan you have open in the builder with this one?")) return;
        writeDraft(draftFromShared(inputs, renamePlan(plan, plan.title.startsWith("Copy of") ? plan.title : `Copy of ${plan.title}`)));
        router.push(routes.itineraryBuilder);
      }}
    >
      <Wand2 /> Customise this trip
    </Button>
  );
}
