"use client";

import Form from "next/form";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Clock, FileText, MapPin, SearchIcon, TrendingUp } from "lucide-react";
import { routes } from "@/lib/routes";
import type { SearchEntity } from "@/lib/search/types";
import { cn } from "@/lib/utils";

/*
 * The site search box: a plain GET form to /search (works without
 * JavaScript), enhanced into an ARIA combobox with instant keyword
 * autocomplete, this device's recent searches and popular searches.
 * Recent searches never leave the browser (localStorage).
 */

const RECENT_KEY = "andaman-chalo:recent-searches";
const MAX_RECENT = 5;
const DEBOUNCE_MS = 120;

interface PageSuggestion {
  title: string;
  url: string;
  type: SearchEntity;
  kind: string | null;
}

type Option =
  | { kind: "query"; text: string; source: "typed" | "recent" | "popular" }
  | { kind: "page"; page: PageSuggestion };

function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function saveRecent(query: string): void {
  const q = query.trim().replace(/\s+/g, " ").slice(0, 200);
  if (!q) return;
  try {
    const next = [q, ...readRecent().filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked (private mode): recent searches are optional.
  }
}

const TYPE_LABEL: Record<SearchEntity, string> = {
  destination: "Place",
  poi: "Things to do",
  guide: "Guide",
  itinerary_template: "Itinerary",
  story: "Story",
};

const typeLabel = (page: PageSuggestion) =>
  page.type === "poi" && page.kind === "attraction"
    ? "Attraction"
    : page.type === "poi" && page.kind === "activity"
      ? "Activity"
      : TYPE_LABEL[page.type];

const searchUrl = (q: string) => `${routes.search}?q=${encodeURIComponent(q.trim())}`;

export function SearchBox({
  className,
  id = "site-search",
  defaultValue = "",
  placeholder = "Search beaches, scuba, ferries…",
  landmarkLabel = "Site search",
  onNavigate,
}: {
  className?: string;
  id?: string;
  /** Name of the search landmark; must differ between boxes on one page (WCAG landmark-unique). */
  landmarkLabel?: string;
  defaultValue?: string;
  placeholder?: string;
  /** Called when a search or suggestion starts a navigation (e.g. to close a menu). */
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const [popular, setPopular] = useState<string[] | null>(null);
  // Page suggestions per lower-cased query, kept for the life of the box.
  const [suggestions, setSuggestions] = useState<Record<string, PageSuggestion[]>>({});

  const typed = value.trim();
  const typedKey = typed.toLowerCase();
  const pages = typedKey.length >= 2 ? (suggestions[typedKey] ?? []) : [];

  // Popular searches: fetched once, the first time the box opens.
  useEffect(() => {
    if (!open || popular !== null) return;
    const controller = new AbortController();
    fetch("/api/search/suggest", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : { popular: [] }))
      .then((data: { popular?: string[] }) => setPopular(data.popular ?? []))
      .catch(() => {});
    return () => controller.abort();
  }, [open, popular]);

  // Page suggestions for what's typed, debounced, only while the box is open
  // (not for the query a results page pre-fills); each query is fetched once.
  const known = typedKey in suggestions;
  useEffect(() => {
    if (!open || typedKey.length < 2 || known) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search/suggest?q=${encodeURIComponent(typedKey)}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : { suggestions: [] }))
        .then((data: { suggestions?: PageSuggestion[] }) =>
          setSuggestions((prev) => ({ ...prev, [typedKey]: (data.suggestions ?? []).slice(0, 6) })),
        )
        .catch(() => {});
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, typedKey, known]);

  const options: Option[] = typed
    ? [{ kind: "query", text: typed, source: "typed" }, ...pages.map((page) => ({ kind: "page" as const, page }))]
    : [
        ...recent.map((text) => ({ kind: "query" as const, text, source: "recent" as const })),
        ...(popular ?? [])
          .filter((p) => !recent.some((r) => r.toLowerCase() === p.toLowerCase()))
          .slice(0, 6)
          .map((text) => ({ kind: "query" as const, text, source: "popular" as const })),
      ];
  const expanded = open && options.length > 0;
  const optionId = (i: number) => `${listId}-option-${i}`;

  function openBox() {
    setRecent(readRecent());
    setOpen(true);
  }

  function choose(option: Option) {
    setOpen(false);
    setActive(-1);
    onNavigate?.();
    if (option.kind === "page") {
      router.push(option.page.url);
      return;
    }
    setValue(option.text);
    saveRecent(option.text);
    router.push(searchUrl(option.text));
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) openBox();
        setActive((i) => (options.length === 0 ? -1 : (i + 1) % options.length));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActive((i) => (options.length === 0 ? -1 : (i - 1 + options.length) % options.length));
        break;
      case "Enter":
        if (expanded && active >= 0 && options[active]) {
          event.preventDefault();
          choose(options[active]);
        }
        break; // otherwise the form submits
      case "Escape":
        if (expanded) {
          event.preventDefault();
          setOpen(false);
          setActive(-1);
        }
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  }

  function clearRecent() {
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {}
    setRecent([]);
    setActive(-1);
    inputRef.current?.focus();
  }

  // Options grouped under headings (APG grouped-listbox pattern).
  const sectionOf = (o: Option): string | null =>
    o.kind === "page" ? "Pages" : o.source === "recent" ? "Recent searches" : o.source === "popular" ? "Popular searches" : null;
  const sections: Array<{ label: string | null; items: Array<{ option: Option; index: number }> }> = [];
  options.forEach((option, index) => {
    const label = sectionOf(option);
    const last = sections.at(-1);
    if (last && last.label === label) last.items.push({ option, index });
    else sections.push({ label, items: [{ option, index }] });
  });

  return (
    <Form
      action={routes.search}
      role="search"
      aria-label={landmarkLabel}
      className={cn("relative", className)}
      onSubmit={() => {
        saveRecent(value);
        setOpen(false);
        onNavigate?.();
      }}
    >
      <label htmlFor={id} className="sr-only">
        Search destinations, activities and guides
      </label>
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        id={id}
        name="q"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        maxLength={200}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setActive(-1);
          if (!open) openBox();
        }}
        onFocus={openBox}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        className="h-10 w-full rounded-full border border-input bg-white pr-4 pl-9 text-sm text-ink placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      />
      <div
        // Keep focus in the input while clicking an option.
        onMouseDown={(e) => e.preventDefault()}
        className={cn(
          "absolute inset-x-0 top-full z-50 mt-2 min-w-72 overflow-hidden rounded-xl border bg-white text-left shadow-lg",
          !expanded && "hidden",
        )}
      >
        <div id={listId} role="listbox" aria-label="Search suggestions" className="max-h-96 overflow-y-auto py-1">
          {sections.map((section, s) => {
            const headingId = `${listId}-group-${s}`;
            return (
              <ul
                key={section.label ?? "typed"}
                role="group"
                aria-labelledby={section.label ? headingId : undefined}
                aria-label={section.label ? undefined : "Search"}
              >
                {section.label && (
                  <li
                    id={headingId}
                    role="presentation"
                    className="px-3 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
                  >
                    {section.label}
                  </li>
                )}
                {section.items.map(({ option, index: i }) => (
                  <li
                    key={option.kind === "page" ? option.page.url : `${option.source}-${option.text}`}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === active}
                    onClick={() => choose(option)}
                    onMouseMove={() => setActive(i)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-ink",
                      i === active && "bg-lagoon-50",
                    )}
                  >
                    {option.kind === "page" ? (
                      <>
                        {option.page.type === "destination" ? (
                          <MapPin className="size-4 shrink-0 text-lagoon-700" aria-hidden />
                        ) : (
                          <FileText className="size-4 shrink-0 text-lagoon-700" aria-hidden />
                        )}
                        <span className="min-w-0 flex-1 truncate">{option.page.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{typeLabel(option.page)}</span>
                      </>
                    ) : (
                      <>
                        {option.source === "recent" ? (
                          <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        ) : option.source === "popular" ? (
                          <TrendingUp className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        ) : (
                          <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        )}
                        <span className="min-w-0 flex-1 truncate">
                          {option.source === "typed" ? (
                            <>
                              Search for <strong className="font-semibold">“{option.text}”</strong>
                            </>
                          ) : (
                            option.text
                          )}
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            );
          })}
        </div>
        {!typed && recent.length > 0 && (
          <div className="border-t px-3 py-2 text-right">
            <button type="button" onClick={clearRecent} className="text-xs font-semibold text-lagoon-700 hover:underline">
              Clear recent searches
            </button>
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {expanded && typed ? `${pages.length} page suggestions` : ""}
      </p>
    </Form>
  );
}
