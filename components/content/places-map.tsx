import Link from "next/link";
import { MapPin } from "lucide-react";
import type { IndexPoi } from "@/lib/data/index-types";
import { showTodos } from "@/lib/content/todo";
import { Section } from "./section";
import { TodoChip } from "./todo-text";
import { categoryLabel } from "./cards";

/**
 * Map block (spec §4 block 9). The interactive map (Leaflet + OSM) arrives
 * with the itinerary builder in Phase 4 as a progressive enhancement; this
 * server-rendered list is what crawlers and no-JS visitors get, with
 * coordinates once they are verified.
 */
export function PlacesMap({ pois, title }: { pois: IndexPoi[]; title: string }) {
  if (pois.length === 0) return null;
  const located = pois.filter((p) => p.lat != null && p.lng != null).length;
  return (
    <Section title={title} id="map">
      <ul className="grid gap-2 sm:grid-cols-2">
        {pois.map((p) => (
          <li key={p.id} className="flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
            <MapPin className="mt-0.5 size-4 shrink-0 text-coral" aria-hidden />
            <span>
              <Link href={p.url} className="font-medium text-ink hover:underline">
                {p.label}
              </Link>
              <span className="text-muted-foreground"> · {categoryLabel(p.category)}</span>
              {p.lat != null && p.lng != null && (
                <span className="block text-xs text-muted-foreground">
                  {p.lat.toFixed(4)}, {p.lng.toFixed(4)}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {located < pois.length && showTodos && (
        <p className="mt-3">
          <TodoChip note={`verified coordinates for ${pois.length - located} of ${pois.length} places`} />
        </p>
      )}
    </Section>
  );
}
