"use client";

import { Loader2, Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PlannerCatalog } from "@/lib/itinerary/catalog";
import { orderedItems } from "@/lib/itinerary/engine";
import type { GenerateMode } from "@/lib/itinerary/events";
import type { PlanDay, TripInputs } from "@/lib/itinerary/schema";
import { dayLabel, itemName } from "@/lib/itinerary/share";

/** Days appear here as the plan streams in; the editor takes over when it's done. */
export function GenerationProgress({
  mode,
  days,
  inputs,
  catalog,
  onCancel,
}: {
  mode: GenerateMode | null;
  days: PlanDay[];
  inputs: TripInputs;
  catalog: PlannerCatalog;
  onCancel: () => void;
}) {
  const total = inputs.days;
  const Icon = mode === "quick" ? Wand2 : Sparkles;
  return (
    <section aria-labelledby="generating-title" aria-busy="true" className="mx-auto max-w-2xl rounded-2xl border bg-sand/60 p-5 sm:p-8">
      <h2 id="generating-title" className="flex items-center gap-2 text-2xl font-bold">
        <Icon className="size-6 text-lagoon" aria-hidden />
        {mode === "quick" ? "Building your plan…" : mode === "ai" ? "Planning your trip…" : "Getting started…"}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
        {mode === "ai"
          ? `Choosing stops from our guide and fitting them around ferries. ${days.length} of ${total} days ready.`
          : mode === "quick"
            ? "Fitting the best stops for your interests into each day."
            : "Looking at the places and routes you picked."}
      </p>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white" aria-hidden>
        <div className="h-full rounded-full bg-lagoon transition-all duration-500" style={{ width: `${Math.max(5, (days.length / total) * 100)}%` }} />
      </div>
      <ol className="mt-5 space-y-2">
        {days.map((day, i) => (
          <li key={day.id} className="rounded-xl border bg-white px-3 py-2 text-sm">
            <span className="font-semibold">{dayLabel(inputs, i)}:</span>{" "}
            {orderedItems(day.items)
              .map((item) => itemName(item, catalog))
              .join(", ") || "Free day"}
          </li>
        ))}
        {Array.from({ length: Math.max(0, total - days.length) }, (_, i) => (
          <li key={`pending-${i}`} className="flex items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-sm text-muted-foreground">
            {i === 0 ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {dayLabel(inputs, days.length + i)}
          </li>
        ))}
      </ol>
      <div className="mt-5 flex justify-end">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
