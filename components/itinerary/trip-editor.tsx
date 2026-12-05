"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { CalendarDays, Info, Plus, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { lookup, transferTitle, type PlannerCatalog } from "@/lib/itinerary/catalog";
import {
  addDay,
  addItem,
  customPlanItem,
  findItem,
  moveItem,
  nudgeItem,
  poiPlanItem,
  removeDay,
  removeItem,
  renamePlan,
  setDayNote,
  swapPoi,
  updateItem,
} from "@/lib/itinerary/edit";
import { orderedItems, type ScheduledTrip } from "@/lib/itinerary/engine";
import { MAX_TRIP_DAYS, newId, type TripInputs, type TripPlan } from "@/lib/itinerary/schema";
import { itemName, travellersText } from "@/lib/itinerary/share";
import { DayCard, type SlotDropData } from "./day-card";
import { PlanItemRow, type ItemDragData, type ItemHandlers } from "./plan-item-row";
import { StopPicker, type PickerState } from "./stop-picker";
import { TripSummary } from "./trip-summary";

type DragData = ItemDragData | SlotDropData;

export function TripEditor({
  plan,
  inputs,
  catalog,
  scheduled,
  notices,
  onPlanChange,
  onInputsChange,
  onUndo,
  canUndo,
  actions,
}: {
  plan: TripPlan;
  inputs: TripInputs;
  catalog: PlannerCatalog;
  scheduled: ScheduledTrip;
  notices: string[];
  onPlanChange: (plan: TripPlan) => void;
  onInputsChange: (inputs: TripInputs) => void;
  onUndo: () => void;
  canUndo: boolean;
  /** Save, share, export and quote controls. */
  actions: React.ReactNode;
}) {
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const { place, poi: poiById } = lookup(catalog);
  const usedPoiIds = useMemo(
    () => new Set(plan.days.flatMap((d) => d.items.flatMap((i) => (i.type === "poi" ? [i.poi_id] : [])))),
    [plan],
  );

  const change = (next: TripPlan | null, failMessage?: string) => {
    if (next) onPlanChange(next);
    else if (failMessage) toast.error(failMessage);
  };

  const handlers: ItemHandlers = {
    onRemove: (id) => change(removeItem(plan, id)),
    onNudge: (id, direction) => change(nudgeItem(plan, id, direction)),
    onMoveToDay: (id, dayIndex) => {
      const found = findItem(plan, id);
      change(found ? moveItem(plan, id, dayIndex, found.item.slot, Number.POSITIVE_INFINITY) : null, `Day ${dayIndex + 1} is full.`);
    },
    onNotes: (id, notes) => change(updateItem(plan, id, { notes })),
    onSwap: (id) => {
      const found = findItem(plan, id);
      if (found?.item.type === "poi") setPicker({ mode: "swap", dayIndex: found.dayIndex, itemId: id, poiId: found.item.poi_id });
    },
  };

  /** Places the day touches, for the picker's "this day's island" filter. */
  const dayPlaces = (dayIndex: number) => {
    const d = scheduled.days[dayIndex];
    const ids = new Set<string>();
    if (d?.startPlaceId) ids.add(d.startPlaceId);
    for (const s of d?.items ?? []) if (s.placeId) ids.add(s.placeId);
    return [...ids];
  };

  const onDragStart = (event: DragStartEvent) => setActiveId(String(event.active.id));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over || active.id === over.id) return;
    const target = over.data.current as (DragData & { sortable?: { index: number } }) | undefined;
    if (!target) return;
    const index = target.kind === "item" ? (target.sortable?.index ?? Number.POSITIVE_INFINITY) : Number.POSITIVE_INFINITY;
    change(moveItem(plan, String(active.id), target.dayIndex, target.slot, index), `Day ${target.dayIndex + 1} is full.`);
  };

  const active = activeId ? findItem(plan, activeId) : null;
  const generated = notices.length > 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-4">
        <div className="space-y-3 rounded-2xl border bg-white p-4">
          {editingTitle ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value = new FormData(e.currentTarget).get("title");
                if (typeof value === "string") change(renamePlan(plan, value));
                setEditingTitle(false);
              }}
              className="flex gap-2"
            >
              <label htmlFor="trip-title" className="sr-only">
                Trip name
              </label>
              <input
                id="trip-title"
                name="title"
                defaultValue={plan.title}
                maxLength={120}
                autoFocus
                className="h-10 flex-1 rounded-lg border px-3 text-lg font-bold"
              />
              <Button type="submit">Rename</Button>
            </form>
          ) : (
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-2xl font-bold">{plan.title}</h2>
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditingTitle(true)}>
                Rename
              </Button>
            </div>
          )}
          {plan.summary ? <p className="text-ink/80">{plan.summary}</p> : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
            <span>
              {plan.days.length} day{plan.days.length === 1 ? "" : "s"} · {travellersText(inputs)}
            </span>
            <label className="flex items-center gap-1.5">
              <CalendarDays className="size-4" aria-hidden />
              <span>Start date</span>
              <input
                type="date"
                value={inputs.startDate ?? ""}
                onChange={(e) => onInputsChange({ ...inputs, startDate: e.target.value || null, month: e.target.value ? null : inputs.month })}
                className="h-8 rounded-lg border bg-white px-2 text-ink"
              />
            </label>
            {canUndo ? (
              <Button type="button" variant="ghost" size="sm" onClick={onUndo}>
                <Undo2 /> Undo
              </Button>
            ) : null}
          </div>
          {actions}
        </div>

        {generated ? (
          <div className="flex gap-2 rounded-xl border border-lagoon/30 bg-lagoon-50 p-3 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-lagoon-700" aria-hidden />
            <ul className="space-y-1">
              {notices.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <p className="text-sm text-muted-foreground">
          Drag stops between times of day and days, or use the arrows. Times are planning estimates: check opening hours and
          ferry timings before you go.
        </p>

        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
          <div className="space-y-4">
            {plan.days.map((day, i) => (
              <DayCard
                key={day.id}
                day={day}
                dayIndex={i}
                dayCount={plan.days.length}
                scheduled={scheduled.days[i]}
                inputs={inputs}
                catalog={catalog}
                handlers={handlers}
                onAddStop={(dayIndex) => setPicker({ mode: "add", dayIndex, placeIds: dayPlaces(dayIndex) })}
                onAddNote={(dayIndex, title) => change(addItem(plan, dayIndex, customPlanItem(title, "afternoon")), "This day is full.")}
                onRemoveDay={(dayIndex) => {
                  const items = plan.days[dayIndex]?.items.length ?? 0;
                  change(removeDay(plan, dayIndex));
                  if (items > 0) toast(`Day ${dayIndex + 1} removed.`, { action: { label: "Undo", onClick: onUndo } });
                }}
                onDayNote={(dayIndex, note) => {
                  if ((plan.days[dayIndex]?.note ?? "") !== note.trim()) change(setDayNote(plan, dayIndex, note));
                }}
              />
            ))}
          </div>
          <DragOverlay>
            {active ? (
              <ul>
                <PlanItemRow
                  item={active.item}
                  name={itemName(active.item, catalog)}
                  scheduled={undefined}
                  warnings={[]}
                  dayIndex={active.dayIndex}
                  dayCount={plan.days.length}
                  overlay
                />
              </ul>
            ) : null}
          </DragOverlay>
        </DndContext>

        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={plan.days.length >= MAX_TRIP_DAYS}
          onClick={() => change(addDay(plan), `Trips can have up to ${MAX_TRIP_DAYS} days.`)}
        >
          <Plus /> Add a day
        </Button>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <TripSummary scheduled={scheduled} dayCount={plan.days.length} />
      </aside>

      <StopPicker
        state={picker}
        catalog={catalog}
        inputs={inputs}
        usedPoiIds={usedPoiIds}
        onClose={() => setPicker(null)}
        onAddPoi={(dayIndex, poi, slot) => {
          change(addItem(plan, dayIndex, poiPlanItem(poi, slot)), "This day is full.");
          setPicker(null);
          toast.success(`${poi.name} added to day ${dayIndex + 1}.`);
        }}
        onAddTransfer={(dayIndex, t, slot) => {
          // Ferries go first in the morning unless the day already ends somewhere else.
          const day = plan.days[dayIndex];
          const endsAt = scheduled.days[dayIndex]?.endPlaceId;
          const at = endsAt && endsAt === t.fromId && orderedItems(day?.items ?? []).some((i) => i.type !== "custom") ? "afternoon" : slot;
          change(
            addItem(plan, dayIndex, { id: newId(), type: "transfer", transfer_route_id: t.id, title: transferTitle(t, place), slot: at }, at === "morning" ? 0 : Number.POSITIVE_INFINITY),
            "This day is full.",
          );
          setPicker(null);
        }}
        onSwap={(itemId, poi) => {
          const old = findItem(plan, itemId);
          change(swapPoi(plan, itemId, poi));
          setPicker(null);
          const oldName = old?.item.type === "poi" ? poiById.get(old.item.poi_id)?.name : undefined;
          toast.success(oldName ? `Swapped ${oldName} for ${poi.name}.` : `${poi.name} added.`);
        }}
      />
    </div>
  );
}
