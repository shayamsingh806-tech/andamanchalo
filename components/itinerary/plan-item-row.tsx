"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  MapPin,
  MoreHorizontal,
  Repeat,
  Ship,
  StickyNote,
  Sunrise,
  Sunset,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ScheduledItem, Warning } from "@/lib/itinerary/engine";
import type { DaySlot, PlanItem } from "@/lib/itinerary/schema";
import { cn } from "cn";
import { durationLabel, timingLabel, travelLabel } from "./labels";

export interface ItemHandlers {
  onRemove: (itemId: string) => void;
  onNudge: (itemId: string, direction: -1 | 1) => void;
  onMoveToDay: (itemId: string, dayIndex: number) => void;
  onNotes: (itemId: string, notes: string) => void;
  onSwap: (itemId: string) => void;
}

/** Drag data carried by each row (read in the editor's onDragEnd). */
export interface ItemDragData {
  kind: "item";
  dayIndex: number;
  slot: DaySlot;
}

export function PlanItemRow({
  item,
  name,
  scheduled,
  warnings,
  dayIndex,
  dayCount,
  handlers,
  overlay = false,
}: {
  item: PlanItem;
  name: string;
  scheduled: ScheduledItem | undefined;
  warnings: Warning[];
  dayIndex: number;
  dayCount: number;
  handlers?: ItemHandlers;
  /** Rendered inside the drag overlay: no sortable hooks or controls. */
  overlay?: boolean;
}) {
  const sortable = useSortable({
    id: item.id,
    data: { kind: "item", dayIndex, slot: item.slot } satisfies ItemDragData,
    disabled: overlay,
  });
  const [editingNotes, setEditingNotes] = useState(false);
  const notesId = useId();
  const style = overlay ? undefined : { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition };
  const Icon = item.type === "transfer" ? Ship : item.type === "custom" ? StickyNote : MapPin;
  const AnchorIcon = scheduled?.anchor === "sunrise" ? Sunrise : scheduled?.anchor === "sunset" ? Sunset : null;
  const meta = [timingLabel(scheduled), durationLabel(scheduled), travelLabel(scheduled)].filter(Boolean);

  return (
    <li
      ref={overlay ? undefined : sortable.setNodeRef}
      style={style}
      className={cn(
        "group rounded-xl border bg-white p-2.5 shadow-xs",
        item.type === "transfer" && "border-lagoon/40 bg-lagoon-50/60",
        item.type === "custom" && "border-dashed",
        scheduled?.missing && "border-destructive/50",
        sortable.isDragging && "opacity-40",
        overlay && "shadow-lg ring-2 ring-lagoon",
      )}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          className="mt-0.5 cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:cursor-grabbing"
          aria-label={`Drag ${name} to another time or day`}
          {...(overlay ? {} : sortable.attributes)}
          {...(overlay ? {} : sortable.listeners)}
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <Icon className={cn("mt-1.5 size-4 shrink-0", item.type === "transfer" ? "text-lagoon-700" : "text-coral")} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-1.5 font-medium leading-snug">
            {scheduled?.url && !overlay ? (
              <Link href={scheduled.url} className="hover:underline">
                {name}
              </Link>
            ) : (
              <span>{name}</span>
            )}
            {AnchorIcon ? <AnchorIcon className="size-4 text-coral" aria-label={scheduled?.anchor === "sunrise" ? "Sunrise" : "Sunset"} /> : null}
            {scheduled?.pin != null ? (
              <span className="rounded-full bg-ink/80 px-1.5 text-[11px] font-semibold text-white" title="Pin on the map">
                {scheduled.pin}
              </span>
            ) : null}
          </p>
          {meta.length > 0 ? <p className="text-xs text-muted-foreground">{meta.join(" · ")}</p> : null}
          {warnings.map((w, i) => (
            <p
              key={`${w.code}-${i}`}
              className={cn("mt-1 flex items-start gap-1 text-xs", w.level === "danger" ? "text-destructive" : w.level === "warn" ? "text-amber-700" : "text-muted-foreground")}
            >
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              <span>{w.message}</span>
            </p>
          ))}
          {item.notes && !editingNotes ? <p className="mt-1 text-sm text-ink/80">{item.notes}</p> : null}
          {editingNotes && handlers ? (
            <form
              className="mt-2 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                const value = new FormData(e.currentTarget).get("notes");
                handlers.onNotes(item.id, typeof value === "string" ? value : "");
                setEditingNotes(false);
              }}
            >
              <label htmlFor={notesId} className="sr-only">
                Note for {name}
              </label>
              <textarea
                id={notesId}
                name="notes"
                defaultValue={item.notes ?? ""}
                maxLength={500}
                rows={2}
                autoFocus
                className="w-full rounded-lg border px-2.5 py-1.5 text-sm"
                placeholder="Booking reference, what to carry, who's joining…"
              />
              <div className="flex gap-2">
                <Button type="submit" size="sm">
                  Save note
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditingNotes(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}
        </div>
        {handlers && !overlay ? (
          <div className="flex shrink-0 items-center">
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${name} earlier`} onClick={() => handlers.onNudge(item.id, -1)}>
              <ArrowUp />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${name} later`} onClick={() => handlers.onNudge(item.id, 1)}>
              <ArrowDown />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`More options for ${name}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {item.type === "poi" ? (
                  <DropdownMenuItem onSelect={() => handlers.onSwap(item.id)}>
                    <Repeat /> Swap for something similar
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onSelect={() => setEditingNotes(true)}>
                  <StickyNote /> {item.notes ? "Edit note" : "Add a note"}
                </DropdownMenuItem>
                {dayCount > 1 ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-xs text-muted-foreground">Move to</DropdownMenuLabel>
                    {Array.from({ length: dayCount }, (_, d) =>
                      d === dayIndex ? null : (
                        <DropdownMenuItem key={d} onSelect={() => handlers.onMoveToDay(item.id, d)}>
                          Day {d + 1}
                        </DropdownMenuItem>
                      ),
                    )}
                  </>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => handlers.onRemove(item.id)}>
                  <Trash2 /> Remove
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>
    </li>
  );
}
