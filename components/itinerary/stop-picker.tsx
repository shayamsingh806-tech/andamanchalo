"use client";

import { MapPin, Search, Ship } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { lookup, transferTitle, type PlannerCatalog, type PlannerPoi, type PlannerTransfer } from "@/lib/itinerary/catalog";
import { excludedReason, matchesInterest, poiScore, similarPois } from "@/lib/itinerary/interests";
import { DAY_SLOTS, INTEREST_LABELS, INTERESTS, SLOT_LABELS, type DaySlot, type TripInputs } from "@/lib/itinerary/schema";
import { cn } from "cn";

/**
 * Sheet for adding a stop or a ferry to a day, or swapping a stop for a
 * similar one. Lists only published places and routes from the catalog.
 */

export type PickerState =
  | { mode: "add"; dayIndex: number; placeIds: string[] }
  | { mode: "swap"; dayIndex: number; itemId: string; poiId: string };

const CATEGORY_LABEL = (c: string) => c.replace(/_/g, " ").replace(/^\w/, (x) => x.toUpperCase());

function defaultSlot(poi: PlannerPoi): DaySlot {
  const t = new Set(poi.bestTimes);
  if (t.size === 0 || t.has("morning") || t.has("sunrise")) return "morning";
  if (t.has("afternoon") || t.has("sunset")) return "afternoon";
  return "evening";
}

function PoiOption({
  poi,
  inputs,
  placeName,
  onPick,
}: {
  poi: PlannerPoi;
  inputs: TripInputs;
  placeName: string | undefined;
  onPick: (poi: PlannerPoi, slot: DaySlot) => void;
}) {
  const [slot, setSlot] = useState<DaySlot>(() => defaultSlot(poi));
  const unsuitable = excludedReason(poi, inputs);
  const interests = INTERESTS.filter((i) => matchesInterest(poi, i) && inputs.interests.includes(i));
  return (
    <li className="rounded-xl border bg-white p-3">
      <div className="flex items-start gap-2">
        <MapPin className="mt-0.5 size-4 shrink-0 text-coral" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{poi.name}</p>
          <p className="text-xs text-muted-foreground">
            {CATEGORY_LABEL(poi.category)}
            {placeName ? ` · ${placeName}` : ""}
            {poi.bestTimes.length > 0 ? ` · best: ${poi.bestTimes.join(", ")}` : ""}
          </p>
          {interests.length > 0 ? (
            <Badge variant="secondary" className="mt-1">
              For you: {interests.map((i) => INTEREST_LABELS[i]).join(", ")}
            </Badge>
          ) : null}
          {unsuitable ? <p className="mt-1 text-xs text-amber-700">May not suit your group: {unsuitable}.</p> : null}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <label className="sr-only" htmlFor={`slot-${poi.id}`}>
          Time of day for {poi.name}
        </label>
        <select
          id={`slot-${poi.id}`}
          value={slot}
          onChange={(e) => setSlot(e.target.value as DaySlot)}
          className="h-8 rounded-lg border bg-white px-2 text-sm"
        >
          {DAY_SLOTS.map((s) => (
            <option key={s} value={s}>
              {SLOT_LABELS[s]}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onPick(poi, slot)}
          className="h-8 rounded-lg bg-lagoon px-3 text-sm font-medium text-white hover:bg-lagoon-700"
        >
          Add
        </button>
      </div>
    </li>
  );
}

export function StopPicker({
  state,
  catalog,
  inputs,
  usedPoiIds,
  onClose,
  onAddPoi,
  onAddTransfer,
  onSwap,
}: {
  state: PickerState | null;
  catalog: PlannerCatalog;
  inputs: TripInputs;
  usedPoiIds: Set<string>;
  onClose: () => void;
  onAddPoi: (dayIndex: number, poi: PlannerPoi, slot: DaySlot) => void;
  onAddTransfer: (dayIndex: number, transfer: PlannerTransfer, slot: DaySlot) => void;
  onSwap: (itemId: string, poi: PlannerPoi) => void;
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"stops" | "ferries">("stops");
  const [placeFilter, setPlaceFilter] = useState<string>("day");
  const { place, poi: poiById } = lookup(catalog);

  const open = state !== null;
  const swapping = state?.mode === "swap" ? poiById.get(state.poiId) : undefined;

  const pois = useMemo(() => {
    if (!state) return [];
    if (state.mode === "swap") {
      const current = poiById.get(state.poiId);
      return current ? similarPois(current, catalog.pois, inputs, usedPoiIds, 8) : [];
    }
    const q = query.trim().toLowerCase();
    const allowed =
      placeFilter === "day" ? new Set(state.placeIds.length > 0 ? state.placeIds : inputs.placeIds) : placeFilter === "all" ? null : new Set([placeFilter]);
    return catalog.pois
      .filter((p) => !usedPoiIds.has(p.id))
      .filter((p) => !allowed || allowed.has(p.placeId))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.category.includes(q) || p.tags.some((t) => t.includes(q)))
      .sort((a, b) => poiScore(b, inputs) - poiScore(a, inputs) || a.name.localeCompare(b.name))
      .slice(0, 60);
  }, [state, query, placeFilter, catalog.pois, inputs, usedPoiIds, poiById]);

  const transfers = useMemo(() => {
    if (state?.mode !== "add") return [];
    const here = new Set(state.placeIds);
    return [...catalog.transfers].sort(
      (a, b) =>
        Number(here.has(b.fromId)) - Number(here.has(a.fromId)) ||
        transferTitle(a, place).localeCompare(transferTitle(b, place)),
    );
  }, [state, catalog.transfers, place]);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setQuery("");
          setTab("stops");
          setPlaceFilter("day");
        }
      }}
    >
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{state?.mode === "swap" ? `Swap ${swapping?.name ?? "this stop"}` : `Add to day ${(state?.dayIndex ?? 0) + 1}`}</SheetTitle>
          <SheetDescription>
            {state?.mode === "swap"
              ? "Similar places nearby that suit your trip."
              : "Places and ferry routes from our guide. Pick a time of day; you can drag it later."}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-3 px-4 pb-6">
          {state?.mode === "add" ? (
            <div role="tablist" aria-label="What to add" className="flex gap-1 rounded-lg bg-muted p-1">
              {(["stops", "ferries"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={cn("flex-1 rounded-md px-3 py-1.5 text-sm font-medium", tab === t ? "bg-white shadow-xs" : "text-muted-foreground")}
                >
                  {t === "stops" ? "Places & activities" : "Ferries & transfers"}
                </button>
              ))}
            </div>
          ) : null}

          {state?.mode === "add" && tab === "stops" ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="relative flex-1">
                <span className="sr-only">Search places</span>
                <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search beaches, museums…"
                  className="h-8 w-full rounded-lg border bg-white pr-2 pl-8 text-sm"
                />
              </label>
              <label>
                <span className="sr-only">Island</span>
                <select value={placeFilter} onChange={(e) => setPlaceFilter(e.target.value)} className="h-8 rounded-lg border bg-white px-2 text-sm">
                  <option value="day">This day&apos;s island</option>
                  <option value="all">All islands</option>
                  {catalog.places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}

          {tab === "ferries" && state?.mode === "add" ? (
            transfers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No routes are published yet.</p>
            ) : (
              <ul className="space-y-2">
                {transfers.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 rounded-xl border bg-white p-3">
                    <Ship className="size-4 shrink-0 text-lagoon-700" aria-hidden />
                    <span className="flex-1 text-sm font-medium">{transferTitle(t, place)}</span>
                    <button
                      type="button"
                      onClick={() => onAddTransfer(state.dayIndex, t, "morning")}
                      className="h-8 rounded-lg bg-lagoon px-3 text-sm font-medium text-white hover:bg-lagoon-700"
                    >
                      Add
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : pois.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {state?.mode === "swap" ? "We don't have a similar place to suggest yet." : "Nothing matches. Try another island or search."}
            </p>
          ) : (
            <ul className="space-y-2">
              {pois.map((p) =>
                state?.mode === "swap" ? (
                  <li key={p.id} className="flex items-center gap-2 rounded-xl border bg-white p-3">
                    <MapPin className="size-4 shrink-0 text-coral" aria-hidden />
                    <span className="flex-1">
                      <span className="block text-sm font-medium">{p.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {CATEGORY_LABEL(p.category)} · {place.get(p.placeId)?.name}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onSwap(state.itemId, p)}
                      className="h-8 rounded-lg bg-lagoon px-3 text-sm font-medium text-white hover:bg-lagoon-700"
                    >
                      Swap
                    </button>
                  </li>
                ) : (
                  <PoiOption
                    key={p.id}
                    poi={p}
                    inputs={inputs}
                    placeName={place.get(p.placeId)?.name}
                    onPick={(poi, slot) => state && onAddPoi(state.dayIndex, poi, slot)}
                  />
                ),
              )}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
