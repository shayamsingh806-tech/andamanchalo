"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Minus, PencilLine, Plus, Sparkles, Wand2 } from "lucide-react";
import { useId, useState } from "react";
import { Controller, useForm, useWatch, type FieldPath } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PlannerCatalog } from "@/lib/itinerary/catalog";
import {
  BUDGET_LABELS,
  BUDGET_LEVELS,
  INTEREST_LABELS,
  INTERESTS,
  MAX_TRIP_DAYS,
  NEED_LABELS,
  PACE_LABELS,
  PACES,
  SPECIAL_NEEDS,
  TRAVELLER_LABELS,
  TRAVELLER_TYPES,
  tripInputsSchema,
  type TripInputs,
} from "@/lib/itinerary/schema";
import { monthLong } from "@/lib/format";
import { cn } from "cn";

/**
 * The trip wizard: six short steps that fill in TripInputs, then either
 * "Plan it for me" (AI when available, else the quick planner) or "I'll
 * plan it myself" (empty days to fill in the editor).
 */

export type PlanMode = "auto" | "manual";

const STEPS: Array<{ title: string; fields: FieldPath<TripInputs>[] }> = [
  { title: "Where do you want to go?", fields: ["placeIds"] },
  { title: "When are you going?", fields: ["startDate", "month", "days"] },
  { title: "Who's travelling?", fields: ["adults", "children", "travellerType"] },
  { title: "What's your budget?", fields: ["budgetLevel", "budgetInr"] },
  { title: "What do you enjoy?", fields: ["interests", "pace"] },
  { title: "Anything we should plan around?", fields: ["needs"] },
];

const PACE_HINTS: Record<(typeof PACES)[number], string> = {
  relaxed: "Two or three stops a day, plenty of downtime",
  balanced: "A full day with breaks",
  packed: "See as much as possible",
};

const todayIso = () => new Date().toISOString().slice(0, 10);

function Chip({
  selected,
  onClick,
  children,
  role = "checkbox",
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  role?: "checkbox" | "radio";
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        selected ? "border-lagoon bg-lagoon text-white" : "border-border bg-white text-ink hover:border-lagoon hover:bg-lagoon-50",
      )}
    >
      {children}
    </button>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border bg-white px-4 py-3">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
          <Minus />
        </Button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const n = Number.parseInt(e.target.value, 10);
            if (!Number.isNaN(n)) onChange(Math.min(max, Math.max(min, n)));
          }}
          className="h-8 w-14 rounded-lg border text-center text-base tabular-nums"
        />
        <Button type="button" variant="outline" size="icon" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
          <Plus />
        </Button>
      </div>
    </div>
  );
}

export function TripWizard({
  catalog,
  initial,
  aiEnabled,
  hasPlan,
  onSubmit,
  onCancel,
}: {
  catalog: PlannerCatalog;
  initial: TripInputs;
  aiEnabled: boolean;
  /** A plan is open in the editor: the wizard will replace it. */
  hasPlan: boolean;
  onSubmit: (inputs: TripInputs, mode: PlanMode) => void;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState(0);
  const [today] = useState(todayIso);
  const [when, setWhen] = useState<"date" | "month" | "unsure">(
    initial.startDate ? "date" : initial.month ? "month" : "unsure",
  );
  const form = useForm<TripInputs>({
    resolver: zodResolver(tripInputsSchema),
    defaultValues: initial,
    mode: "onTouched",
  });
  const { control, handleSubmit, trigger, setValue, formState } = form;
  const query = useWatch({ control, name: "query" });
  const headingId = useId();
  const places = [...catalog.places].sort((a, b) => a.sortOrder - b.sortOrder);
  const last = step === STEPS.length - 1;

  const next = async () => {
    if (await trigger(STEPS[step]!.fields)) setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };
  const submit = (mode: PlanMode) =>
    handleSubmit((values) => onSubmit(tripInputsSchema.parse(values), mode))();

  const toggle = <T extends string>(list: readonly T[], value: T) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  const errorText = (name: FieldPath<TripInputs>) => {
    const error = name.split(".").reduce<unknown>((e, key) => (e as Record<string, unknown> | undefined)?.[key], formState.errors) as
      | { message?: string }
      | undefined;
    return error?.message ? (
      <p role="alert" className="mt-2 text-sm text-destructive">
        {name === "placeIds" ? "Pick at least one place." : error.message}
      </p>
    ) : null;
  };

  return (
    <section aria-labelledby={headingId} className="mx-auto max-w-2xl rounded-2xl border bg-sand/60 p-5 sm:p-8">
      <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
        <span>
          Step {step + 1} of {STEPS.length}
        </span>
        {onCancel ? (
          <button type="button" onClick={onCancel} className="font-medium text-lagoon-700 hover:underline">
            Back to my plan
          </button>
        ) : null}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white" aria-hidden>
        <div className="h-full rounded-full bg-lagoon transition-all" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
      </div>
      <h2 id={headingId} className="mt-5 text-2xl font-bold">
        {STEPS[step]!.title}
      </h2>

      <form
        className="mt-5 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (last) void submit("auto");
          else void next();
        }}
        noValidate
      >
        {step === 0 && (
          <div>
            {places.length === 0 ? (
              <p className="text-muted-foreground">No destinations are published yet.</p>
            ) : (
              <Controller
                control={control}
                name="placeIds"
                render={({ field }) => (
                  <div role="group" aria-label="Places" className="flex flex-wrap gap-2">
                    {places.map((p) => (
                      <Chip key={p.id} selected={field.value.includes(p.id)} onClick={() => field.onChange(toggle(field.value, p.id))}>
                        {p.label}
                      </Chip>
                    ))}
                  </div>
                )}
              />
            )}
            <p className="mt-3 text-sm text-muted-foreground">We&apos;ll work out the order and the ferries between islands.</p>
            {errorText("placeIds")}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div role="radiogroup" aria-label="Dates" className="flex flex-wrap gap-2">
              {(
                [
                  ["date", "I know my dates"],
                  ["month", "I know the month"],
                  ["unsure", "Not sure yet"],
                ] as const
              ).map(([value, label]) => (
                <Chip
                  key={value}
                  role="radio"
                  selected={when === value}
                  onClick={() => {
                    setWhen(value);
                    if (value !== "date") setValue("startDate", null);
                    if (value !== "month") setValue("month", null);
                  }}
                >
                  {label}
                </Chip>
              ))}
            </div>
            {when === "date" && (
              <Controller
                control={control}
                name="startDate"
                render={({ field }) => (
                  <label className="block text-sm font-medium">
                    First day of the trip
                    <Input
                      type="date"
                      min={today}
                      className="mt-1 h-10 max-w-xs bg-white"
                      value={field.value ?? ""}
                      onChange={(e) => field.onChange(e.target.value || null)}
                      onBlur={field.onBlur}
                    />
                  </label>
                )}
              />
            )}
            {when === "month" && (
              <Controller
                control={control}
                name="month"
                render={({ field }) => (
                  <label className="block text-sm font-medium">
                    Month
                    <select
                      className="mt-1 block h-10 w-full max-w-xs rounded-lg border bg-white px-2.5"
                      value={field.value ?? ""}
                      onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : null)}
                    >
                      <option value="">Choose a month</option>
                      {Array.from({ length: 12 }, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          {monthLong(i + 1)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              />
            )}
            {errorText("startDate")}
            <Controller
              control={control}
              name="days"
              render={({ field }) => (
                <Stepper label="Days" value={field.value} min={1} max={MAX_TRIP_DAYS} onChange={field.onChange} />
              )}
            />
            <p className="text-sm text-muted-foreground">Count the day you arrive and the day you fly home.</p>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <Controller
              control={control}
              name="adults"
              render={({ field }) => <Stepper label="Adults" value={field.value} min={1} max={30} onChange={field.onChange} />}
            />
            <Controller
              control={control}
              name="children"
              render={({ field }) => <Stepper label="Children" value={field.value} min={0} max={30} onChange={field.onChange} />}
            />
            <Controller
              control={control}
              name="travellerType"
              render={({ field }) => (
                <div role="radiogroup" aria-label="Type of trip" className="flex flex-wrap gap-2 pt-2">
                  {TRAVELLER_TYPES.map((t) => (
                    <Chip key={t} role="radio" selected={field.value === t} onClick={() => field.onChange(t)}>
                      {TRAVELLER_LABELS[t]}
                    </Chip>
                  ))}
                </div>
              )}
            />
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <Controller
              control={control}
              name="budgetLevel"
              render={({ field }) => (
                <div role="radiogroup" aria-label="Budget level" className="flex flex-wrap gap-2">
                  {BUDGET_LEVELS.map((b) => (
                    <Chip key={b} role="radio" selected={field.value === b} onClick={() => field.onChange(field.value === b ? null : b)}>
                      {BUDGET_LABELS[b]}
                    </Chip>
                  ))}
                </div>
              )}
            />
            <Controller
              control={control}
              name="budgetInr"
              render={({ field }) => (
                <label className="block text-sm font-medium">
                  Total budget for the group in ₹ (optional)
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1000}
                    placeholder="e.g. 80000"
                    className="mt-1 h-10 max-w-xs bg-white"
                    value={field.value ?? ""}
                    onChange={(e) => {
                      const n = Number.parseInt(e.target.value, 10);
                      field.onChange(Number.isNaN(n) ? null : Math.max(0, n));
                    }}
                    onBlur={field.onBlur}
                  />
                </label>
              )}
            />
            {errorText("budgetInr")}
            <p className="text-sm text-muted-foreground">
              We use this to choose between ferries and to flag costs. Prices are shown only where we&apos;ve verified them.
            </p>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <Controller
              control={control}
              name="interests"
              render={({ field }) => (
                <div role="group" aria-label="Interests" className="flex flex-wrap gap-2">
                  {INTERESTS.map((i) => (
                    <Chip key={i} selected={field.value.includes(i)} onClick={() => field.onChange(toggle(field.value, i))}>
                      {INTEREST_LABELS[i]}
                    </Chip>
                  ))}
                </div>
              )}
            />
            <Controller
              control={control}
              name="pace"
              render={({ field }) => (
                <div role="radiogroup" aria-label="Pace" className="grid gap-2 sm:grid-cols-3">
                  {PACES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={field.value === p}
                      onClick={() => field.onChange(p)}
                      className={cn(
                        "rounded-xl border p-3 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                        field.value === p ? "border-lagoon bg-lagoon-50" : "bg-white hover:border-lagoon",
                      )}
                    >
                      <span className="block font-semibold">{PACE_LABELS[p]}</span>
                      <span className="block text-sm text-muted-foreground">{PACE_HINTS[p]}</span>
                    </button>
                  ))}
                </div>
              )}
            />
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <Controller
              control={control}
              name="needs"
              render={({ field }) => (
                <div role="group" aria-label="Special needs" className="flex flex-wrap gap-2">
                  {SPECIAL_NEEDS.map((n) => (
                    <Chip key={n} selected={field.value.includes(n)} onClick={() => field.onChange(toggle(field.value, n))}>
                      {NEED_LABELS[n]}
                    </Chip>
                  ))}
                </div>
              )}
            />
            <p className="text-sm text-muted-foreground">
              We&apos;ll leave out stops that don&apos;t suit your group and flag anything to check.
            </p>
            {hasPlan ? (
              <p className="rounded-lg bg-coral-50 px-3 py-2 text-sm text-ink">A new plan replaces the one you have open.</p>
            ) : null}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
          <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
            <ArrowLeft /> Back
          </Button>
          {last ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="lg" onClick={() => void submit("manual")}>
                <PencilLine /> I&apos;ll plan it myself
              </Button>
              <Button type="submit" size="lg" className="px-4">
                {aiEnabled ? <Sparkles /> : <Wand2 />} Plan it for me
              </Button>
            </div>
          ) : (
            <Button type="submit" size="lg" className="px-4">
              Next <ArrowRight />
            </Button>
          )}
        </div>
        {last && (
          <p className="text-xs text-muted-foreground">
            {aiEnabled
              ? "Plans are drafted with AI using only places and routes from our guide, then checked for opening days, ferry days and diving before flights."
              : "Plans are built from places and routes in our guide and checked for opening days, ferry days and diving before flights."}
          </p>
        )}
      </form>
      {query ? <p className="mt-4 text-xs text-muted-foreground">Starting from your search: “{query}”</p> : null}
    </section>
  );
}
