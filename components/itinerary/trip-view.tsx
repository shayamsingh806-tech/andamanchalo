import { MapPin, Ship, StickyNote, Sunrise, Sunset } from "lucide-react";
import Link from "next/link";
import type { PlannerCatalog } from "@/lib/itinerary/catalog";
import { orderedItems, type ScheduledTrip } from "@/lib/itinerary/engine";
import { SLOT_LABELS, type TripInputs, type TripPlan } from "@/lib/itinerary/schema";
import { dayLabel, itemName } from "@/lib/itinerary/share";
import { durationLabel, timingLabel, travelLabel } from "./labels";

/** Read-only day-by-day view of a trip (shared links). Server-rendered. */
export function TripView({
  plan,
  inputs,
  catalog,
  scheduled,
}: {
  plan: TripPlan;
  inputs: TripInputs;
  catalog: PlannerCatalog;
  scheduled: ScheduledTrip;
}) {
  return (
    <ol className="space-y-4">
      {plan.days.map((day, i) => {
        const timed = new Map(scheduled.days[i]?.items.map((s) => [s.item.id, s]) ?? []);
        const items = orderedItems(day.items);
        return (
          <li key={day.id} id={`day-${i + 1}`} className="rounded-2xl border bg-sand/50 p-4">
            <h2 className="text-lg font-bold">{dayLabel(inputs, i)}</h2>
            {items.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Free day</p> : null}
            <ul className="mt-2 space-y-2">
              {items.map((item) => {
                const s = timed.get(item.id);
                const Icon = item.type === "transfer" ? Ship : item.type === "custom" ? StickyNote : MapPin;
                const meta = [timingLabel(s) ?? SLOT_LABELS[item.slot], durationLabel(s), travelLabel(s)].filter(Boolean);
                return (
                  <li key={item.id} className="flex gap-2 rounded-xl border bg-white p-2.5">
                    <Icon className={item.type === "transfer" ? "mt-0.5 size-4 shrink-0 text-lagoon-700" : "mt-0.5 size-4 shrink-0 text-coral"} aria-hidden />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-medium">
                        {s?.url ? (
                          <Link href={s.url} className="hover:underline">
                            {itemName(item, catalog)}
                          </Link>
                        ) : (
                          itemName(item, catalog)
                        )}
                        {s?.anchor === "sunrise" ? <Sunrise className="size-4 text-coral" aria-label="Sunrise" /> : null}
                        {s?.anchor === "sunset" ? <Sunset className="size-4 text-coral" aria-label="Sunset" /> : null}
                      </p>
                      <p className="text-xs text-muted-foreground">{meta.join(" · ")}</p>
                      {item.notes ? <p className="mt-1 text-sm">{item.notes}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            {day.note ? <p className="mt-2 text-sm">{day.note}</p> : null}
          </li>
        );
      })}
    </ol>
  );
}
