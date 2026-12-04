import Link from "next/link";
import { Car, MapPin, Plane, Sailboat, Ship, type LucideIcon } from "lucide-react";
import type { IndexPoi } from "@/lib/data/index-types";
import type { ItineraryItem } from "@/lib/data/pages";
import type { Enums } from "@/lib/supabase/database.types";
import { formatDuration } from "@/lib/format";
import { LastVerified } from "./last-verified";
import { TodoText } from "./todo-text";
import { MODE_LABEL } from "./transfer-list";

const SLOT_LABEL: Record<Enums<"day_slot">, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };

const MODE_ICON: Record<Enums<"transfer_mode">, LucideIcon> = {
  ferry_govt: Ship,
  ferry_private: Ship,
  flight: Plane,
  road: Car,
  boat: Sailboat,
};

/**
 * Day-by-day timeline of a sample itinerary: one ordered list per day, each
 * stop labelled with its time slot. Ferry/road legs show their mode, route
 * and (verified) duration. Plain HTML: readable without JavaScript and easy
 * for answer engines to quote.
 */
export function ItineraryDays({
  items,
  days,
  pois,
  places,
}: {
  items: ItineraryItem[];
  days: number;
  pois: Map<string, IndexPoi>;
  places: Map<string, string>;
}) {
  return (
    <ol className="space-y-6">
      {Array.from({ length: days }, (_, i) => i + 1).map((day) => {
        // Stops pointing at an attraction that is no longer published are left out.
        const dayItems = items.filter((item) => item.day === day && (!item.poiId || pois.has(item.poiId)));
        return (
          <li key={day} className="rounded-2xl border p-5">
            <h3 className="font-heading text-lg font-semibold">Day {day}</h3>
            {dayItems.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Free day: rest, or add something in the Itinerary Builder.</p>
            ) : (
              <ol className="mt-3 space-y-3 border-l-2 border-lagoon-50 pl-4">
                {dayItems.map((item) => (
                  <li key={item.id} className="relative">
                    <span className="absolute top-2 -left-[1.4rem] size-2.5 rounded-full bg-lagoon" aria-hidden />
                    <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      {SLOT_LABEL[item.slot]}
                      {item.startTime && <> · {item.startTime.slice(0, 5)}</>}
                      {item.durationMinutes != null && <> · {formatDuration(item.durationMinutes)}</>}
                    </p>
                    <ItemBody item={item} pois={pois} places={places} />
                  </li>
                ))}
              </ol>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function ItemBody({ item, pois, places }: { item: ItineraryItem; pois: Map<string, IndexPoi>; places: Map<string, string> }) {
  const poi = item.poiId ? pois.get(item.poiId) : undefined;
  const t = item.transfer;
  if (t) {
    const Icon = MODE_ICON[t.mode];
    const duration = formatDuration(t.durationMin, t.durationMax);
    return (
      <div className="mt-0.5 text-sm">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <Icon className="size-4 text-lagoon" aria-hidden />
          {MODE_LABEL[t.mode]}: {places.get(t.fromId) ?? "?"} → {places.get(t.toId) ?? "?"}
          {duration && <span className="font-normal text-muted-foreground">(about {duration})</span>}
        </p>
        {item.notes && (
          <p className="mt-1 text-muted-foreground">
            <TodoText value={item.notes} />
          </p>
        )}
        {t.notes && (
          <p className="mt-1 text-muted-foreground">
            <TodoText value={t.notes} />
          </p>
        )}
        <LastVerified verifiedAt={t.verifiedAt} className="mt-1" />
      </div>
    );
  }
  return (
    <div className="mt-0.5">
      <p className="flex items-center gap-2 font-semibold text-ink">
        <MapPin className="size-4 shrink-0 text-coral" aria-hidden />
        {poi ? (
          <Link href={poi.url} className="hover:underline">
            {poi.label}
          </Link>
        ) : (
          <TodoText value={item.customTitle ?? "Free time"} />
        )}
      </p>
      {item.notes && (
        <p className="mt-1 text-sm text-muted-foreground">
          <TodoText value={item.notes} />
        </p>
      )}
    </div>
  );
}
