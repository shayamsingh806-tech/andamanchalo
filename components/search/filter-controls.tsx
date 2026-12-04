import Form from "next/form";
import Link from "next/link";
import { SlidersHorizontal, Sparkles, X } from "lucide-react";
import type { IndexDestination } from "@/lib/data/index-types";
import { monthLong } from "@/lib/format";
import { routes } from "@/lib/routes";
import {
  CATEGORY_LABELS,
  PARAM_OF,
  TRAVELLER_LABELS,
  filterLabel,
  searchHref,
  type SearchState,
} from "@/lib/search/filters";
import { FILTER_KEYS, POI_CATEGORIES, TRAVELLER_TYPES, type FilterKey, type SearchFilters } from "@/lib/search/types";

/*
 * Filter chips and the filter form on /search. Everything is a link or a GET
 * form, so filtering works without JavaScript and every state has a URL.
 */

const chipClass =
  "inline-flex items-center gap-1 rounded-full border bg-white py-1 pr-1.5 pl-3 text-sm text-ink hover:border-lagoon";

function Chip({ label, href, removeLabel }: { label: string; href: string; removeLabel: string }) {
  return (
    <li>
      <Link href={href} className={chipClass} aria-label={removeLabel}>
        {label}
        <X className="size-3.5 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}

/**
 * The visitor's filters (removable) and the ones the AI read from the query
 * (removable one by one, or all at once with ai=0).
 */
export function FilterChips({
  state,
  aiFilters,
  relaxed,
  placeName,
}: {
  state: SearchState;
  aiFilters: SearchFilters;
  relaxed: boolean;
  placeName: (slug: string) => string | undefined;
}) {
  const explicitKeys = FILTER_KEYS.filter((k) => state.explicit[k] !== undefined);
  const aiKeys = state.ai
    ? FILTER_KEYS.filter((k) => aiFilters[k] !== undefined && state.explicit[k] === undefined && !state.drop.includes(k))
    : [];
  if (explicitKeys.length === 0 && aiKeys.length === 0 && state.ai) return null;

  const without = (key: FilterKey): SearchState => {
    const explicit = { ...state.explicit };
    delete explicit[key];
    return { ...state, explicit };
  };

  return (
    <div className="space-y-2">
      {aiKeys.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="inline-flex items-center gap-1 text-sm text-muted-foreground">
            <Sparkles className="size-4 text-lagoon-700" aria-hidden />
            {relaxed ? "Read from your search, but nothing matched all of these, so they're not applied:" : "Read from your search:"}
          </p>
          <ul className="flex flex-wrap gap-2">
            {aiKeys.map((key) => {
              const label = filterLabel(key, aiFilters, placeName)!;
              return (
                <Chip
                  key={key}
                  label={label}
                  href={searchHref({ ...state, drop: [...state.drop, key] })}
                  removeLabel={`Remove filter: ${label}`}
                />
              );
            })}
          </ul>
          {aiKeys.length > 1 && (
            <Link href={searchHref({ ...state, ai: false, drop: [] })} className="text-sm font-semibold text-lagoon-700 hover:underline">
              Ignore all
            </Link>
          )}
        </div>
      )}
      {explicitKeys.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-muted-foreground">Your filters:</p>
          <ul className="flex flex-wrap gap-2">
            {explicitKeys.map((key) => {
              const label = filterLabel(key, state.explicit, placeName)!;
              return <Chip key={key} label={label} href={searchHref(without(key))} removeLabel={`Remove filter: ${label}`} />;
            })}
          </ul>
        </div>
      )}
      {!state.ai && (
        <p className="text-sm text-muted-foreground">
          Filters from your search are off.{" "}
          <Link href={searchHref({ ...state, ai: true })} className="font-semibold text-lagoon-700 hover:underline">
            Turn them back on
          </Link>
        </p>
      )}
    </div>
  );
}

const BUDGETS = [20_000, 40_000, 60_000, 100_000, 150_000];
const DAYS = [2, 3, 4, 5, 6, 7, 10, 14];

const selectClass =
  "h-9 w-full rounded-lg border border-input bg-white px-2 text-sm text-ink focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30";

/**
 * Explicit filters. The form starts from the filters in effect (the AI's
 * included) and submits with ai=0, so what the visitor sees selected is
 * exactly what applies.
 */
export function FilterForm({
  state,
  applied,
  places,
}: {
  state: SearchState;
  applied: SearchFilters;
  places: IndexDestination[];
}) {
  const field = (key: FilterKey, label: string, options: Array<[string, string]>) => (
    <div>
      <label htmlFor={`filter-${key}`} className="mb-1 block text-xs font-semibold text-muted-foreground">
        {label}
      </label>
      <select id={`filter-${key}`} name={PARAM_OF[key]} defaultValue={applied[key]?.toString() ?? ""} className={selectClass}>
        <option value="">Any</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <details className="group rounded-xl border bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal className="size-4 text-lagoon-700" aria-hidden /> Filters
      </summary>
      <Form action={routes.search} className="border-t p-4">
        <input type="hidden" name="q" value={state.q} />
        {state.group && <input type="hidden" name="type" value={state.group} />}
        <input type="hidden" name="ai" value="0" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {field("place", "Place", places.map((p) => [p.slug, p.name]))}
          {field("category", "Type", POI_CATEGORIES.filter((c) => c !== "other").map((c) => [c, CATEGORY_LABELS[c]]))}
          {field("month", "Month", Array.from({ length: 12 }, (_, i) => [String(i + 1), monthLong(i + 1)]))}
          {field(
            "budgetMaxInr",
            "Budget",
            BUDGETS.map((b) => [String(b), filterLabel("budgetMaxInr", { budgetMaxInr: b }, () => undefined)!]),
          )}
          {field("durationDays", "Trip length", DAYS.map((d) => [String(d), `Up to ${d} days`]))}
          {field("travellerType", "Travelling as", TRAVELLER_TYPES.map((t) => [t, TRAVELLER_LABELS[t]]))}
        </div>
        <div className="mt-4 flex items-center gap-4">
          <button
            type="submit"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/85"
          >
            Apply filters
          </button>
          <Link href={searchHref({ q: state.q, group: state.group, ai: false })} className="text-sm font-semibold text-lagoon-700 hover:underline">
            Clear all
          </Link>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Type only narrows attractions and activities. Pages that don&apos;t list a month, budget or traveller type are always included.
        </p>
      </Form>
    </details>
  );
}
