"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Plus, Ship, StickyNote, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { lookup, type PlannerCatalog } from "@/lib/itinerary/catalog";
import { orderedItems, type ScheduledDay } from "@/lib/itinerary/engine";
import { DAY_SLOTS, MAX_ITEMS_PER_DAY, SLOT_LABELS, type DaySlot, type PlanDay, type TripInputs } from "@/lib/itinerary/schema";
import { dayLabel, itemName } from "@/lib/itinerary/share";
import { cn } from "cn";
import { costLabel, formatMinutes } from "./labels";
import { PlanItemRow, type ItemHandlers } from "./plan-item-row";
import { DAY_COLOURS } from "./route-map-colours";

/** Drag data for an empty or end-of-slot drop target. */
export interface SlotDropData {
  kind: "slot";
  dayIndex: number;
  slot: DaySlot;
}

export const slotDropId = (dayId: string, slot: DaySlot) => `slot:${dayId}:${slot}`;

function SlotList({
  day,
  dayIndex,
  slot,
  children,
  itemIds,
}: {
  day: PlanDay;
  dayIndex: number;
  slot: DaySlot;
  children: React.ReactNode;
  itemIds: string[];
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: slotDropId(day.id, slot),
    data: { kind: "slot", dayIndex, slot } satisfies SlotDropData,
  });
  return (
    <div>
      <h4 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{SLOT_LABELS[slot]}</h4>
      <SortableContext id={slotDropId(day.id, slot)} items={itemIds} strategy={verticalListSortingStrategy}>
        <ul
          ref={setNodeRef}
          className={cn(
            "min-h-11 space-y-1.5 rounded-xl p-1 transition-colors",
            itemIds.length === 0 && "border border-dashed border-border",
            isOver && "bg-lagoon-50 ring-2 ring-lagoon/40",
          )}
        >
          {children}
          {itemIds.length === 0 ? (
            <li className="px-2 py-2 text-xs text-muted-foreground" aria-hidden>
              Drop a stop here
            </li>
          ) : null}
        </ul>
      </SortableContext>
    </div>
  );
}

export function DayCard({
  day,
  dayIndex,
  dayCount,
  scheduled,
  inputs,
  catalog,
  handlers,
  onAddStop,
  onAddNote,
  onRemoveDay,
  onDayNote,
}: {
  day: PlanDay;
  dayIndex: number;
  dayCount: number;
  scheduled: ScheduledDay | undefined;
  inputs: TripInputs;
  catalog: PlannerCatalog;
  handlers: ItemHandlers;
  onAddStop: (dayIndex: number) => void;
  onAddNote: (dayIndex: number, title: string) => void;
  onRemoveDay: (dayIndex: number) => void;
  onDayNote: (dayIndex: number, note: string) => void;
}) {
  const [addingNote, setAddingNote] = useState(false);
  const { place } = lookup(catalog);
  const ordered = orderedItems(day.items);
  const timed = new Map(scheduled?.items.map((s) => [s.item.id, s]) ?? []);
  const itemWarnings = (id: string) => scheduled?.warnings.filter((w) => w.itemId === id) ?? [];
  const dayWarnings = scheduled?.warnings.filter((w) => !w.itemId) ?? [];
  const where = [scheduled?.startPlaceId, scheduled?.endPlaceId]
    .filter((id, i, all): id is string => Boolean(id) && all.indexOf(id) === i)
    .map((id) => place.get(id)?.name)
    .filter(Boolean)
    .join(" → ");
  const load = scheduled ? Math.min(1.25, scheduled.loadMin / Math.max(1, scheduled.capacityMin)) : 0;
  const cost = scheduled ? costLabel(scheduled.cost) : null;
  const full = day.items.length >= MAX_ITEMS_PER_DAY;
  const colour = DAY_COLOURS[dayIndex % DAY_COLOURS.length];

  return (
    <article id={`day-${dayIndex + 1}`} aria-labelledby={`day-${dayIndex + 1}-title`} className="scroll-mt-24 rounded-2xl border bg-sand/50 p-3 sm:p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={`day-${dayIndex + 1}-title`} className="flex items-center gap-2 text-lg font-bold">
            <span className="inline-block size-3 rounded-full" style={{ background: colour }} aria-hidden />
            {dayLabel(inputs, dayIndex)}
          </h3>
          {where ? <p className="text-sm text-muted-foreground">{where}</p> : null}
        </div>
        <div className="flex items-center gap-1">
          {scheduled?.hasFerry ? <Ship className="size-4 text-lagoon-700" aria-label="Ferry day" /> : null}
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove day ${dayIndex + 1}`} disabled={dayCount <= 1} onClick={() => onRemoveDay(dayIndex)}>
            <Trash2 />
          </Button>
        </div>
      </header>

      {scheduled ? (
        <div className="mt-2">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>
              About {formatMinutes(scheduled.loadMin)} of activities and travel
              {scheduled.travelMin + scheduled.transferMin > 0 ? ` (${formatMinutes(scheduled.travelMin + scheduled.transferMin)} getting around)` : ""}
            </span>
            {cost ? <span>{cost}</span> : null}
          </div>
          <div
            className="mt-1 h-1.5 overflow-hidden rounded-full bg-white"
            role="meter"
            aria-label="How full this day is"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(load * 100)}
          >
            <div
              className={cn("h-full rounded-full", load > 1 ? "bg-destructive" : load > 0.85 ? "bg-amber-500" : "bg-lagoon")}
              style={{ width: `${Math.min(100, load * 100)}%` }}
            />
          </div>
        </div>
      ) : null}

      {dayWarnings.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {dayWarnings.map((w, i) => (
            <li
              key={`${w.code}-${i}`}
              className={cn(
                "flex items-start gap-1.5 rounded-lg px-2 py-1.5 text-xs",
                w.level === "danger" ? "bg-destructive/10 text-destructive" : w.level === "warn" ? "bg-amber-50 text-amber-800" : "bg-white text-muted-foreground",
              )}
            >
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              {w.message}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-3 space-y-3">
        {DAY_SLOTS.map((slot) => {
          const items = ordered.filter((i) => i.slot === slot);
          return (
            <SlotList key={slot} day={day} dayIndex={dayIndex} slot={slot} itemIds={items.map((i) => i.id)}>
              {items.map((item) => (
                <PlanItemRow
                  key={item.id}
                  item={item}
                  name={itemName(item, catalog)}
                  scheduled={timed.get(item.id)}
                  warnings={itemWarnings(item.id)}
                  dayIndex={dayIndex}
                  dayCount={dayCount}
                  handlers={handlers}
                />
              ))}
            </SlotList>
          );
        })}
      </div>

      {addingNote ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("title");
            if (typeof value === "string" && value.trim()) onAddNote(dayIndex, value);
            setAddingNote(false);
          }}
        >
          <label className="sr-only" htmlFor={`note-${day.id}`}>
            Note for day {dayIndex + 1}
          </label>
          <input
            id={`note-${day.id}`}
            name="title"
            maxLength={120}
            autoFocus
            placeholder="e.g. Lunch at the hotel, free time"
            className="h-8 flex-1 rounded-lg border bg-white px-2.5 text-sm"
          />
          <Button type="submit" size="sm">
            Add
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAddingNote(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={full} onClick={() => onAddStop(dayIndex)}>
            <Plus /> Add a stop or ferry
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={full} onClick={() => setAddingNote(true)}>
            <StickyNote /> Add a note
          </Button>
          {full ? <span className="self-center text-xs text-muted-foreground">This day is full.</span> : null}
        </div>
      )}

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted-foreground">{day.note ? "Day notes" : "Add notes for this day"}</summary>
        <textarea
          defaultValue={day.note ?? ""}
          maxLength={500}
          rows={2}
          aria-label={`Notes for day ${dayIndex + 1}`}
          onBlur={(e) => onDayNote(dayIndex, e.target.value)}
          className="mt-2 w-full rounded-lg border bg-white px-2.5 py-1.5 text-sm"
        />
      </details>
    </article>
  );
}
