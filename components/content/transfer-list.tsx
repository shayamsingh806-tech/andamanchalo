import { Car, Plane, Sailboat, Ship, type LucideIcon } from "lucide-react";
import type { TransferRoute } from "@/lib/data/pages";
import type { Enums } from "@/lib/supabase/database.types";
import { formatDuration, formatPriceRange } from "@/lib/format";
import { LastVerified } from "./last-verified";
import { TodoText } from "./todo-text";

export const MODE_LABEL: Record<Enums<"transfer_mode">, string> = {
  ferry_govt: "Government ferry",
  ferry_private: "Private ferry",
  flight: "Flight",
  road: "By road",
  boat: "Boat",
};

const MODE_ICON: Record<Enums<"transfer_mode">, LucideIcon> = {
  ferry_govt: Ship,
  ferry_private: Ship,
  flight: Plane,
  road: Car,
  boat: Sailboat,
};

/**
 * Inter-island routes from transfer_routes. Durations, fares and operators
 * appear only once an editor has entered and verified them; until then the
 * notes carry the TODO-VERIFY placeholders.
 */
export function TransferList({ routes, names }: { routes: TransferRoute[]; names: Map<string, string> }) {
  if (routes.length === 0) return null;
  return (
    <ul className="divide-y rounded-xl border">
      {routes.map((r) => {
        const Icon = MODE_ICON[r.mode];
        const duration = formatDuration(r.durationMin, r.durationMax);
        const price = formatPriceRange(r.priceMin, r.priceMax);
        return (
          <li key={r.id} className="flex gap-3 p-4">
            <Icon className="mt-0.5 size-5 shrink-0 text-lagoon" aria-hidden />
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-ink">
                {names.get(r.fromId) ?? "?"} → {names.get(r.toId) ?? "?"}: {MODE_LABEL[r.mode]}
              </p>
              {(duration || price || r.operatorNames.length > 0) && (
                <p className="mt-0.5 text-muted-foreground">
                  {[duration && `About ${duration}`, price, r.operatorNames.join(", ")].filter(Boolean).join(" · ")}
                </p>
              )}
              {r.notes && (
                <p className="mt-1 text-muted-foreground">
                  <TodoText value={r.notes} />
                </p>
              )}
              <LastVerified verifiedAt={r.verifiedAt} className="mt-1" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
