"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { saveItineraryItems } from "@/lib/admin/actions";
import type { AdminItineraryItem, EditorOptions } from "@/lib/admin/types";
import type { Enums } from "@/lib/supabase/database.types";
import { inputClass, SmallButton, StatusLine, SubmitButton, useAdminAction } from "../form-bits";

/*
 * The "Days and stops" tab of a sample itinerary: for each day, the
 * morning, afternoon and evening stops (an attraction or activity, a
 * transfer, or a titled free stop), in order. Saved all at once.
 */

type Slot = Enums<"day_slot">;
type Kind = "poi" | "transfer" | "other";
const SLOTS: Array<{ value: Slot; label: string }> = [
  { value: "morning", label: "Morning" },
  { value: "afternoon", label: "Afternoon" },
  { value: "evening", label: "Evening" },
];

interface Stop {
  key: number;
  day: number;
  slot: Slot;
  kind: Kind;
  poi_id: string;
  transfer_route_id: string;
  custom_title: string;
  notes: string;
  start_time: string;
  duration_minutes: string;
}

const slotIndex = (s: Slot) => SLOTS.findIndex((x) => x.value === s);

function toStop(it: AdminItineraryItem, key: number): Stop {
  return {
    key,
    day: it.day,
    slot: it.slot,
    kind: it.poi_id ? "poi" : it.transfer_route_id ? "transfer" : "other",
    poi_id: it.poi_id ?? "",
    transfer_route_id: it.transfer_route_id ?? "",
    custom_title: it.custom_title ?? "",
    notes: it.notes ?? "",
    // The database returns "07:30:00".
    start_time: it.start_time?.slice(0, 5) ?? "",
    duration_minutes: it.duration_minutes != null ? String(it.duration_minutes) : "",
  };
}

export function ItineraryItemsEditor({ id, days, items, options }: { id: string; days: number; items: AdminItineraryItem[]; options: EditorOptions }) {
  const nextKey = useRef(items.length);
  const [stops, setStops] = useState<Stop[]>(() =>
    [...items]
      .sort((a, b) => a.day - b.day || slotIndex(a.slot) - slotIndex(b.slot) || a.position - b.position)
      .map((it, i) => toStop(it, i)),
  );
  const { pending, status, run } = useAdminAction();

  const update = (key: number, patch: Partial<Stop>) => setStops((s) => s.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const remove = (key: number) => setStops((s) => s.filter((x) => x.key !== key));
  const add = (day: number) =>
    setStops((s) => [
      ...s,
      { key: nextKey.current++, day, slot: "morning", kind: "poi", poi_id: "", transfer_route_id: "", custom_title: "", notes: "", start_time: "", duration_minutes: "" },
    ]);
  /** Swap with the neighbouring stop in the same day and slot. */
  const move = (key: number, dir: -1 | 1) =>
    setStops((s) => {
      const i = s.findIndex((x) => x.key === key);
      const me = s[i];
      const same = s.map((x, j) => ({ x, j })).filter(({ x }) => x.day === me.day && x.slot === me.slot);
      const at = same.findIndex(({ j }) => j === i);
      const other = same[at + dir];
      if (!other) return s;
      const copy = [...s];
      [copy[i], copy[other.j]] = [copy[other.j], copy[i]];
      return copy;
    });

  const save = () => {
    // Order by day and slot; within a slot, the order shown.
    const ordered = stops
      .map((s, i) => ({ s, i }))
      .sort((a, b) => a.s.day - b.s.day || slotIndex(a.s.slot) - slotIndex(b.s.slot) || a.i - b.i)
      .map(({ s }) => ({
        day: s.day,
        slot: s.slot,
        poi_id: s.kind === "poi" ? s.poi_id || null : null,
        transfer_route_id: s.kind === "transfer" ? s.transfer_route_id || null : null,
        custom_title: s.custom_title,
        notes: s.notes,
        start_time: s.start_time,
        duration_minutes: s.duration_minutes ? Number(s.duration_minutes) : null,
      }));
    run(() => saveItineraryItems(id, ordered), { success: "Saved." });
  };

  const outOfRange = stops.filter((s) => s.day > days);

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="text-sm text-muted-foreground">
        {days} {days === 1 ? "day" : "days"} (change the length in Details). Timings and durations are optional; leave them empty rather than guess.
      </p>
      {outOfRange.length ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {outOfRange.length} {outOfRange.length === 1 ? "stop is" : "stops are"} after day {days}. Remove them or make the itinerary longer.
        </p>
      ) : null}
      {Array.from({ length: Math.max(days, ...stops.map((s) => s.day)) }, (_, d) => d + 1).map((day) => {
        const today = stops.filter((s) => s.day === day);
        return (
          <section key={day} aria-labelledby={`day-${day}`} className="space-y-3 rounded-xl border bg-white p-4">
            <h2 id={`day-${day}`} className="font-semibold">
              Day {day}
            </h2>
            {today.length === 0 ? <p className="text-sm text-muted-foreground">No stops yet.</p> : null}
            {SLOTS.map(({ value, label }) => {
              const inSlot = today.filter((s) => s.slot === value);
              if (!inSlot.length) return null;
              return (
                <div key={value} className="space-y-2">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase">{label}</h3>
                  <ol className="space-y-2">
                    {inSlot.map((s, i) => (
                      <li key={s.key}>
                        <StopRow
                          stop={s}
                          days={days}
                          options={options}
                          first={i === 0}
                          last={i === inSlot.length - 1}
                          onChange={(patch) => update(s.key, patch)}
                          onMove={(dir) => move(s.key, dir)}
                          onRemove={() => remove(s.key)}
                        />
                      </li>
                    ))}
                  </ol>
                </div>
              );
            })}
            <SmallButton onClick={() => add(day)} disabled={stops.length >= 200}>
              Add a stop to day {day}
            </SmallButton>
          </section>
        );
      })}
      <div className="sticky bottom-0 flex items-center gap-3 border-t bg-white/95 py-3 backdrop-blur">
        <SubmitButton pending={pending}>Save days and stops</SubmitButton>
        <StatusLine status={status} />
      </div>
    </form>
  );
}

function StopRow({
  stop,
  days,
  options,
  first,
  last,
  onChange,
  onMove,
  onRemove,
}: {
  stop: Stop;
  days: number;
  options: EditorOptions;
  first: boolean;
  last: boolean;
  onChange: (patch: Partial<Stop>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const uid = useId();
  const f = (name: string) => `${uid}-${name}`;
  return (
    <div className="grid gap-3 rounded-lg border p-3 md:grid-cols-6">
      <div className="space-y-1">
        <label htmlFor={f("kind")} className="text-xs font-medium">
          Type
        </label>
        <select id={f("kind")} className={inputClass} value={stop.kind} onChange={(e) => onChange({ kind: e.target.value as Kind })}>
          <option value="poi">Attraction or activity</option>
          <option value="transfer">Transfer</option>
          <option value="other">Other (title only)</option>
        </select>
      </div>
      <div className="space-y-1 md:col-span-3">
        {stop.kind === "poi" ? (
          <>
            <label htmlFor={f("poi")} className="text-xs font-medium">
              Attraction or activity
            </label>
            <select id={f("poi")} className={inputClass} value={stop.poi_id} required onChange={(e) => onChange({ poi_id: e.target.value })}>
              <option value="">Choose…</option>
              {options.pois.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </>
        ) : stop.kind === "transfer" ? (
          <>
            <label htmlFor={f("transfer")} className="text-xs font-medium">
              Transfer
            </label>
            <select
              id={f("transfer")}
              className={inputClass}
              value={stop.transfer_route_id}
              required
              onChange={(e) => onChange({ transfer_route_id: e.target.value })}
            >
              <option value="">Choose…</option>
              {options.transfers.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </>
        ) : (
          <>
            <label htmlFor={f("title")} className="text-xs font-medium">
              Title
            </label>
            <input id={f("title")} className={inputClass} value={stop.custom_title} required maxLength={120} onChange={(e) => onChange({ custom_title: e.target.value })} />
          </>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor={f("day")} className="text-xs font-medium">
          Day and time of day
        </label>
        <div className="flex gap-1">
          <select id={f("day")} aria-label="Day" className={inputClass} value={stop.day} onChange={(e) => onChange({ day: Number(e.target.value) })}>
            {Array.from({ length: Math.max(days, stop.day) }, (_, d) => (
              <option key={d + 1} value={d + 1}>
                {d + 1}
              </option>
            ))}
          </select>
          <select aria-label="Time of day" className={inputClass} value={stop.slot} onChange={(e) => onChange({ slot: e.target.value as Slot })}>
            {SLOTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex items-end justify-end gap-1">
        <SmallButton aria-label="Move stop up" disabled={first} onClick={() => onMove(-1)}>
          <ArrowUp className="size-3" aria-hidden />
        </SmallButton>
        <SmallButton aria-label="Move stop down" disabled={last} onClick={() => onMove(1)}>
          <ArrowDown className="size-3" aria-hidden />
        </SmallButton>
        <SmallButton aria-label="Remove stop" className="text-destructive" onClick={onRemove}>
          <Trash2 className="size-3" aria-hidden />
        </SmallButton>
      </div>
      {stop.kind !== "other" ? (
        <div className="space-y-1 md:col-span-2">
          <label htmlFor={f("title2")} className="text-xs font-medium">
            Title (optional)
          </label>
          <input id={f("title2")} className={inputClass} value={stop.custom_title} maxLength={120} onChange={(e) => onChange({ custom_title: e.target.value })} />
        </div>
      ) : null}
      <div className={stop.kind !== "other" ? "space-y-1 md:col-span-2" : "space-y-1 md:col-span-4"}>
        <label htmlFor={f("notes")} className="text-xs font-medium">
          Notes (optional)
        </label>
        <input id={f("notes")} className={inputClass} value={stop.notes} maxLength={1000} onChange={(e) => onChange({ notes: e.target.value })} />
      </div>
      <div className="space-y-1">
        <label htmlFor={f("start")} className="text-xs font-medium">
          Start time
        </label>
        <input id={f("start")} type="time" className={inputClass} value={stop.start_time} onChange={(e) => onChange({ start_time: e.target.value })} />
      </div>
      <div className="space-y-1">
        <label htmlFor={f("duration")} className="text-xs font-medium">
          Minutes
        </label>
        <input
          id={f("duration")}
          type="number"
          min={1}
          max={1440}
          className={inputClass}
          value={stop.duration_minutes}
          onChange={(e) => onChange({ duration_minutes: e.target.value })}
        />
      </div>
    </div>
  );
}
