"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { browser } from "react-dom";
import { toast } from "sonner";
import { getMyTrip, saveTrip, setTripShared } from "@/lib/itinerary/actions";
import type { PlannerCatalog } from "@/lib/itinerary/catalog";
import { readDraft, writeDraft, type Draft } from "@/lib/itinerary/draft";
import { addItem, bestSpotFor, planHasPoi, poiPlanItem } from "@/lib/itinerary/edit";
import { scheduleTrip } from "@/lib/itinerary/engine";
import { readEvents, type AiPlanStatus, type GenerateMode } from "@/lib/itinerary/events";
import { blankPlan, greedyPlan, templatePlaceIds, templatePlan } from "@/lib/itinerary/greedy";
import {
  MAX_TRIP_DAYS,
  TRAVELLER_TYPES,
  defaultInputs,
  uuidString,
  type GeneratedBy,
  type PlanDay,
  type TripInputs,
  type TripPlan,
} from "@/lib/itinerary/schema";
import { routes } from "@/lib/routes";
import { GenerationProgress } from "./generation-progress";
import { QuoteDialog } from "./quote-dialog";
import { TripActions } from "./trip-actions";
import { TripEditor } from "./trip-editor";
import { TripWizard, type PlanMode } from "./trip-wizard";

/*
 * The itinerary builder: wizard → (streamed) plan → editor. Browser-only:
 * the working copy lives in localStorage so guests can plan without an
 * account, and the page's server HTML stays static.
 *
 * URL parameters (applied once, then removed from the address bar):
 *   template=<slug>  open a sample itinerary
 *   trip=<uuid>      open one of my saved trips
 *   add=<poi id>     add a stop (to the open plan, or to the next one)
 *   place=<slug>, q, month, budget, days, traveller   prefill the wizard
 *   save=1           save the draft (after logging in)
 */

type View = "loading" | "wizard" | "generating" | "editor";

interface BuilderState {
  view: View;
  draft: Draft;
  history: TripPlan[];
  pendingAdd: string | null;
  autoSave: boolean;
  loadTripId: string | null;
}

interface Generation {
  mode: GenerateMode | null;
  days: PlanDay[];
}

const HISTORY = 30;

const emptyDraft = (inputs: TripInputs): Draft => ({
  inputs,
  plan: null,
  generatedBy: null,
  templateId: null,
  tripId: null,
  shareId: null,
  dirty: false,
  notices: [],
});

/** Add a stop where it fits best, unless it's already in the plan. */
function withStop(plan: TripPlan, inputs: TripInputs, catalog: PlannerCatalog, poiId: string): { plan: TripPlan; added: string | null } {
  const poi = catalog.pois.find((p) => p.id === poiId);
  if (!poi || planHasPoi(plan, poiId)) return { plan, added: null };
  const spot = bestSpotFor(plan, scheduleTrip(plan, inputs, catalog), poi);
  const next = addItem(plan, spot.dayIndex, poiPlanItem(poi, spot.slot));
  return next ? { plan: next, added: `${poi.name} added to day ${spot.dayIndex + 1}.` } : { plan, added: null };
}

function intParam(value: string | null, min: number, max: number): number | null {
  if (!value || !/^\d{1,9}$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

function initialState(catalog: PlannerCatalog, params: URLSearchParams): { state: BuilderState; message: string | null } {
  const saved = readDraft();
  const base: BuilderState = {
    view: "wizard",
    draft: saved ?? emptyDraft(defaultInputs()),
    history: [],
    pendingAdd: null,
    autoSave: params.get("save") === "1",
    loadTripId: null,
  };

  const trip = uuidString.safeParse(params.get("trip"));
  if (trip.success) return { state: { ...base, view: "loading", loadTripId: trip.data }, message: null };

  const template = catalog.templates.find((t) => t.slug === params.get("template"));
  if (template) {
    const plan = templatePlan(template, catalog);
    const inputs: TripInputs = { ...defaultInputs(templatePlaceIds(template, catalog)), days: plan.days.length };
    return {
      state: {
        ...base,
        view: "editor",
        draft: { ...emptyDraft(inputs), plan, generatedBy: "template", templateId: template.id, dirty: true },
        history: saved?.plan ? [saved.plan] : [],
      },
      message: saved?.plan ? "Opened the sample itinerary. Undo brings back the plan you had open." : null,
    };
  }

  const add = uuidString.safeParse(params.get("add"));
  if (saved?.plan) {
    if (add.success) {
      const { plan, added } = withStop(saved.plan, saved.inputs, catalog, add.data);
      return {
        state: { ...base, view: "editor", draft: { ...saved, plan, dirty: saved.dirty || added !== null }, history: added ? [saved.plan] : [] },
        message: added ?? "That stop is already in your plan.",
      };
    }
    return { state: { ...base, view: "editor" }, message: null };
  }

  // No plan yet: prefill the wizard from the link.
  const inputs = { ...base.draft.inputs };
  const placeIds = new Set(inputs.placeIds);
  const place = catalog.places.find((p) => p.slug === params.get("place"));
  if (place) placeIds.add(place.id);
  const addPoi = add.success ? catalog.pois.find((p) => p.id === add.data) : undefined;
  if (addPoi) placeIds.add(addPoi.placeId);
  inputs.placeIds = [...placeIds].filter((id) => catalog.places.some((p) => p.id === id));
  const q = params.get("q")?.trim().slice(0, 300);
  if (q) inputs.query = q;
  const month = intParam(params.get("month"), 1, 12);
  if (month) {
    inputs.month = month;
    inputs.startDate = null;
  }
  const days = intParam(params.get("days"), 1, MAX_TRIP_DAYS);
  if (days) inputs.days = days;
  const budget = intParam(params.get("budget"), 1000, 100_000_000);
  if (budget) inputs.budgetInr = budget;
  const traveller = params.get("traveller");
  const type = TRAVELLER_TYPES.find((t) => t === traveller);
  if (type) inputs.travellerType = type;
  return { state: { ...base, draft: { ...base.draft, inputs }, pendingAdd: addPoi?.id ?? null }, message: null };
}

const AI_NOTICE: Partial<Record<AiPlanStatus, string>> = {
  rate_limited: "You've reached this hour's limit for AI plans, so this is a quick plan built from our guide. Edit it freely.",
  failed: "Our AI planner didn't finish, so this is a quick plan built from our guide. Edit it freely.",
};

export function ItineraryBuilder({ catalog, aiEnabled }: { catalog: PlannerCatalog; aiEnabled: boolean }) {
  use(browser("The itinerary builder keeps your plan in this browser (localStorage)."));
  const params = useSearchParams();
  const router = useRouter();
  const [init] = useState(() => initialState(catalog, new URLSearchParams(params.toString())));
  const [state, setState] = useState<BuilderState>(init.state);
  const [generation, setGeneration] = useState<Generation>({ mode: null, days: [] });
  const [saving, setSaving] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const draftRef = useRef(state.draft);

  const { draft } = state;
  const plan = draft.plan;
  const scheduled = useMemo(() => (plan ? scheduleTrip(plan, draft.inputs, catalog) : null), [plan, draft.inputs, catalog]);

  // Keep the latest draft for async callbacks, and in localStorage.
  useEffect(() => {
    draftRef.current = draft;
    writeDraft(draft);
  }, [draft]);

  // Apply the URL once, then tidy the address bar so a reload doesn't re-apply it.
  useEffect(() => {
    if (init.message) toast(init.message);
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, [init.message]);

  const save = useCallback(async (): Promise<boolean> => {
    const current = draftRef.current;
    if (!current.plan) return false;
    setSaving(true);
    const attempt = (id: string | null) =>
      saveTrip({ id: id ?? undefined, inputs: current.inputs, plan: current.plan, generatedBy: current.generatedBy, templateId: current.templateId });
    let res = await attempt(current.tripId);
    // The saved copy was deleted (e.g. from My Trips): save as a new trip.
    if (!res.ok && res.error === "not_found" && current.tripId) res = await attempt(null);
    setSaving(false);
    if (!res.ok) {
      if (res.error === "login") {
        toast("Log in to save your trip. Your plan stays here while you do.");
        router.push(`${routes.login}?next=${encodeURIComponent(`${routes.itineraryBuilder}?save=1`)}`);
      } else {
        toast.error(res.message);
      }
      return false;
    }
    const { trip } = res;
    setState((s) => ({
      ...s,
      draft: {
        ...s.draft,
        tripId: trip.id,
        shareId: trip.shareId,
        // Edits made while saving stay unsaved.
        dirty: s.draft.plan !== current.plan || s.draft.inputs !== current.inputs,
      },
    }));
    draftRef.current = { ...draftRef.current, tripId: trip.id, shareId: trip.shareId };
    toast.success("Saved to My Trips.", { action: { label: "View", onClick: () => router.push(routes.myTrips) } });
    return true;
  }, [router]);

  const share = useCallback(async (shared: boolean): Promise<{ shareId: string | null } | null> => {
    const id = draftRef.current.tripId;
    if (!id) return null;
    const res = await setTripShared(id, shared);
    if (!res.ok) {
      toast.error(res.message);
      return null;
    }
    setState((s) => ({ ...s, draft: { ...s.draft, shareId: res.shareId } }));
    draftRef.current = { ...draftRef.current, shareId: res.shareId };
    return { shareId: res.shareId };
  }, []);

  // ?trip=<id>: open a saved trip.
  useEffect(() => {
    const id = state.loadTripId;
    if (!id) return;
    let cancelled = false;
    void getMyTrip(id).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        if (res.error === "login") {
          router.push(`${routes.login}?next=${encodeURIComponent(`${routes.itineraryBuilder}?trip=${id}`)}`);
          return;
        }
        toast.error(res.message);
        setState((s) => ({ ...s, view: s.draft.plan ? "editor" : "wizard", loadTripId: null }));
        return;
      }
      const t = res.trip;
      setState((s) => ({
        ...s,
        view: "editor",
        loadTripId: null,
        history: s.draft.plan ? [s.draft.plan] : [],
        draft: {
          inputs: t.inputs,
          plan: t.plan,
          generatedBy: t.generatedBy,
          templateId: null,
          tripId: t.id,
          shareId: t.shareId,
          dirty: false,
          notices: [],
        },
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [state.loadTripId, router]);

  // ?save=1 after logging in: save the draft once.
  useEffect(() => {
    if (!state.autoSave || state.view !== "editor") return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setState((s) => ({ ...s, autoSave: false }));
      if (draftRef.current.plan && (draftRef.current.dirty || !draftRef.current.tripId)) await save();
    });
    return () => {
      cancelled = true;
    };
  }, [state.autoSave, state.view, save]);

  const changePlan = (next: TripPlan) =>
    setState((s) => ({
      ...s,
      history: s.draft.plan ? [...s.history, s.draft.plan].slice(-HISTORY) : s.history,
      draft: { ...s.draft, plan: next, inputs: { ...s.draft.inputs, days: next.days.length }, dirty: true },
    }));

  const changeInputs = (inputs: TripInputs) => setState((s) => ({ ...s, draft: { ...s.draft, inputs, dirty: true } }));

  const undo = () =>
    setState((s) => {
      const previous = s.history.at(-1);
      if (!previous) return s;
      return {
        ...s,
        history: s.history.slice(0, -1),
        draft: { ...s.draft, plan: previous, inputs: { ...s.draft.inputs, days: previous.days.length }, dirty: true },
      };
    });

  /** A new plan from the wizard: a new trip (not yet saved). */
  const finish = (inputs: TripInputs, next: TripPlan, generatedBy: GeneratedBy, notices: string[]) =>
    setState((s) => {
      let planned = next;
      const extra: string[] = [];
      if (s.pendingAdd) {
        const { plan: withAdd, added } = withStop(planned, inputs, catalog, s.pendingAdd);
        planned = withAdd;
        if (added) extra.push(added);
      }
      return {
        ...s,
        view: "editor",
        pendingAdd: null,
        history: s.draft.plan ? [...s.history, s.draft.plan].slice(-HISTORY) : s.history,
        draft: {
          inputs: { ...inputs, days: planned.days.length },
          plan: planned,
          generatedBy,
          templateId: null,
          tripId: null,
          shareId: null,
          dirty: true,
          notices: [...notices, ...extra].slice(0, 50),
        },
      };
    });

  const generate = async (inputs: TripInputs, mode: PlanMode) => {
    if (mode === "manual") return finish(inputs, blankPlan(inputs, catalog), "manual", []);
    if (!aiEnabled) {
      const quick = greedyPlan(inputs, catalog);
      return finish(inputs, quick.plan, "greedy", quick.notices);
    }
    setState((s) => ({ ...s, view: "generating", draft: { ...s.draft, inputs } }));
    setGeneration({ mode: null, days: [] });
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch("/api/itinerary/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputs }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      for await (const event of readEvents(res.body)) {
        if (event.type === "start") {
          setGeneration({ mode: event.mode, days: [] });
        } else if (event.type === "day") {
          setGeneration((g) => ({ ...g, days: [...g.days.slice(0, event.index), event.day] }));
        } else {
          const notice = AI_NOTICE[event.aiStatus];
          finish(inputs, event.plan, event.generatedBy, notice ? [notice, ...event.notices] : event.notices);
          return;
        }
      }
      throw new Error("The plan stream ended early");
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error("itinerary generation failed", error);
      // Offline or a server error: the quick planner runs right here in the browser.
      const quick = greedyPlan(inputs, catalog);
      finish(inputs, quick.plan, "greedy", ["We couldn't reach the planner, so this is a quick plan built from our guide.", ...quick.notices]);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const cancelGeneration = () => {
    abortRef.current?.abort();
    setState((s) => ({ ...s, view: s.draft.plan ? "editor" : "wizard" }));
  };

  useEffect(() => () => abortRef.current?.abort(), []);

  if (state.view === "loading") {
    return <div className="h-96 animate-pulse rounded-2xl bg-muted/60" aria-busy="true" aria-label="Opening your trip" />;
  }

  if (state.view === "generating") {
    return (
      <GenerationProgress mode={generation.mode} days={generation.days} inputs={draft.inputs} catalog={catalog} onCancel={cancelGeneration} />
    );
  }

  if (state.view === "wizard" || !plan || !scheduled) {
    return (
      <TripWizard
        // A fresh form whenever the starting inputs change (e.g. "Start over").
        key={JSON.stringify(draft.inputs)}
        catalog={catalog}
        initial={draft.inputs}
        aiEnabled={aiEnabled}
        hasPlan={Boolean(plan)}
        onSubmit={(inputs, mode) => void generate(inputs, mode)}
        onCancel={plan ? () => setState((s) => ({ ...s, view: "editor" })) : undefined}
      />
    );
  }

  const shareUrl = draft.shareId ? `${window.location.origin}${routes.sharedTrip(draft.shareId)}` : null;

  return (
    <>
      <TripEditor
        plan={plan}
        inputs={draft.inputs}
        catalog={catalog}
        scheduled={scheduled}
        notices={draft.notices}
        onPlanChange={changePlan}
        onInputsChange={changeInputs}
        onUndo={undo}
        canUndo={state.history.length > 0}
        actions={
          <TripActions
            plan={plan}
            inputs={draft.inputs}
            catalog={catalog}
            scheduled={scheduled}
            tripId={draft.tripId}
            shareId={draft.shareId}
            dirty={draft.dirty}
            saving={saving}
            onSave={save}
            onShare={share}
            onQuote={() => setQuoteOpen(true)}
            // The open plan stays until a new one replaces it (and Undo brings it back).
            onStartOver={() => setState((s) => ({ ...s, view: "wizard" }))}
          />
        }
      />
      <QuoteDialog open={quoteOpen} onOpenChange={setQuoteOpen} inputs={draft.inputs} plan={plan} tripId={draft.tripId} shareUrl={shareUrl} />
    </>
  );
}
