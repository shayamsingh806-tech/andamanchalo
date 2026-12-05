import type { BlockType } from "@/lib/content/blocks";
import { VERDICTS } from "@/lib/content/blocks";
import { MONTHS_LONG } from "@/lib/format";
import { Constants } from "@/lib/supabase/database.types";
import type { ContentType } from "./entities";
import type { Option } from "./types";

export type { Option };

/*
 * Form descriptions for the admin editors. One renderer
 * (components/admin/fields-editor) draws any of these, so the page details
 * forms and the fact block forms share the same inputs, lists and checks.
 * The server validates with lib/admin/schemas and lib/content/blocks.
 */


/** Option lists loaded from the database (see loadOptions). */
export type OptionSource = "authors" | "countries" | "regions" | "places" | "tags" | "regionsAndPlaces";

interface Base {
  key: string;
  label: string;
  hint?: string;
}

export type FieldSpec =
  | (Base & { kind: "text"; max?: number; rows?: number; placeholder?: string; required?: boolean })
  | (Base & { kind: "date" })
  | (Base & { kind: "number"; min?: number; max?: number; step?: number })
  | (Base & { kind: "boolean" })
  /** Yes / No / Not known (null): for facts we may not have checked yet. */
  | (Base & { kind: "tristate" })
  | (Base & { kind: "select"; options: readonly Option[] | OptionSource; numeric?: boolean; empty?: string })
  | (Base & { kind: "checkboxes"; options: readonly Option[] | OptionSource; numeric?: boolean })
  | (Base & { kind: "strings"; itemLabel: string; max?: number; rows?: number; itemMax?: number })
  | (Base & { kind: "objects"; itemLabel: string; fields: FieldSpec[]; max?: number })
  /** The table block: `caption`, `columns` and `rows` on the value itself. */
  | (Base & { kind: "table" })
  | (Base & { kind: "doc"; headings: ReadonlyArray<2 | 3 | 4> })
  /** A list of media ids, chosen from the image library. */
  | (Base & { kind: "media"; max: number })
  /** Several short fields side by side. */
  | { kind: "row"; key: string; fields: FieldSpec[] };

const opts = (values: readonly string[], label: (v: string) => string = humanise): Option[] =>
  values.map((v) => ({ value: v, label: label(v) }));

export const humanise = (v: string) => (v.charAt(0).toUpperCase() + v.slice(1)).replace(/_/g, " ");

const E = Constants.public.Enums;
const MONTH_OPTIONS: Option[] = MONTHS_LONG.map((m, i) => ({ value: String(i + 1), label: m }));
const WEEKDAY_OPTIONS: Option[] = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => ({
  value: String(i),
  label: d,
}));
const TRAVEL_MODES = opts(["flight", "ferry", "road", "boat", "walk", "other"]);

const TODO_HINT = "Write TODO-VERIFY: followed by a note for anything not yet checked; it never shows on the live site.";

/* ---- page details --------------------------------------------------------- */

export const sourcesField: FieldSpec = {
  kind: "objects",
  key: "sources",
  label: "Sources",
  hint: "Official pages and other references for the facts on this page (https links).",
  itemLabel: "Source",
  max: 30,
  fields: [
    { kind: "text", key: "title", label: "Title", max: 200, required: true },
    { kind: "text", key: "url", label: "Link (https)", max: 500, required: true, placeholder: "https://" },
    {
      kind: "row",
      key: "meta",
      fields: [
        { kind: "text", key: "publisher", label: "Publisher", max: 120 },
        { kind: "date", key: "accessed", label: "Checked on" },
      ],
    },
  ],
};

const editorialFields: FieldSpec[] = [
  {
    kind: "text",
    key: "summary",
    label: "Summary",
    rows: 3,
    max: 500,
    hint: "One or two sentences. Used in lists, search results and as the description when no SEO description is set. Required to publish.",
  },
  { kind: "text", key: "quick_answer", label: "Quick answer", rows: 4, max: 600, hint: `The direct answer shown at the top of the page. ${TODO_HINT}` },
  { kind: "checkboxes", key: "tag_ids", label: "Interests", options: "tags", hint: "Used by search filters and the itinerary builder." },
  {
    kind: "row",
    key: "bylines",
    fields: [
      { kind: "select", key: "author_id", label: "Author", options: "authors", empty: "No byline (the team)" },
      { kind: "select", key: "fact_checked_by_id", label: "Fact-checked by", options: "authors", empty: "Not fact-checked" },
    ],
  },
  sourcesField,
];

const geoRow: FieldSpec = {
  kind: "row",
  key: "geo",
  fields: [
    { kind: "number", key: "lat", label: "Latitude", min: -90, max: 90, step: 0.000001 },
    { kind: "number", key: "lng", label: "Longitude", min: -180, max: 180, step: 0.000001 },
  ],
};

const altNames: FieldSpec = {
  kind: "strings",
  key: "alt_names",
  label: "Other names",
  itemLabel: "Name",
  max: 20,
  itemMax: 120,
  hint: "Official or local names people search for (e.g. Swaraj Dweep).",
};

const sameAs: FieldSpec = {
  kind: "strings",
  key: "same_as",
  label: "Same as (profiles elsewhere)",
  itemLabel: "https link",
  max: 20,
  itemMax: 500,
  hint: "Wikipedia, Wikidata or official pages about the same thing. Used in structured data.",
};

const triRow = (keys: Array<[string, string]>): FieldSpec => ({
  kind: "row",
  key: keys.map((k) => k[0]).join("-"),
  fields: keys.map(([key, label]) => ({ kind: "tristate", key, label })),
});

export function detailFields(type: ContentType): FieldSpec[] {
  switch (type) {
    case "country":
    case "region":
    case "place":
      return [
        {
          kind: "row",
          key: "names",
          fields: [
            { kind: "text", key: "name", label: "Name", max: 120, required: true },
            { kind: "text", key: "display_name", label: "Display name", max: 160, hint: "e.g. Havelock Island (Swaraj Dweep)" },
          ],
        },
        ...(type === "country"
          ? [{ kind: "text", key: "iso_code", label: "ISO code", max: 10 } as FieldSpec]
          : [
              {
                kind: "select",
                key: "parent_id",
                label: type === "region" ? "Country" : "Region",
                options: type === "region" ? "countries" : "regions",
                empty: "Choose…",
              } as FieldSpec,
            ]),
        altNames,
        geoRow,
        { kind: "number", key: "sort_order", label: "Order in menus", min: 0, max: 10_000, step: 1, hint: "Lower numbers come first." },
        sameAs,
        ...editorialFields,
      ];
    case "attraction":
    case "activity":
      return [
        {
          kind: "row",
          key: "names",
          fields: [
            { kind: "text", key: "name", label: "Name", max: 120, required: true },
            { kind: "text", key: "display_name", label: "Display name", max: 160 },
          ],
        },
        {
          kind: "row",
          key: "where",
          fields: [
            { kind: "select", key: "destination_id", label: "Place", options: "places", empty: "Choose…" },
            { kind: "select", key: "category", label: "Category", options: opts(E.poi_category) },
            { kind: "text", key: "area", label: "Area", max: 80, hint: "e.g. Beach No. 7" },
          ],
        },
        geoRow,
        {
          kind: "row",
          key: "duration",
          fields: [
            { kind: "number", key: "duration_min_minutes", label: "Shortest visit (minutes)", min: 1, step: 5 },
            { kind: "number", key: "duration_max_minutes", label: "Longest visit (minutes)", min: 1, step: 5 },
          ],
        },
        { kind: "checkboxes", key: "best_time_of_day", label: "Best time of day", options: opts(E.time_of_day) },
        { kind: "checkboxes", key: "best_months", label: "Best months", options: MONTH_OPTIONS, numeric: true },
        { kind: "checkboxes", key: "closed_weekdays", label: "Closed on", options: WEEKDAY_OPTIONS, numeric: true, hint: "Only when confirmed by an official source." },
        {
          kind: "row",
          key: "price",
          fields: [
            { kind: "number", key: "price_min_inr", label: "Lowest price (₹)", min: 0, step: 1 },
            { kind: "number", key: "price_max_inr", label: "Highest price (₹)", min: 0, step: 1 },
          ],
        },
        { kind: "text", key: "price_note", label: "Price note", max: 300, hint: `Leave prices empty unless verified. ${TODO_HINT}` },
        triRow([
          ["requires_booking", "Booking needed"],
          ["permit_required", "Permit needed"],
          ["requires_swimming", "Swimming needed"],
        ]),
        { kind: "text", key: "permit_note", label: "Permit note", max: 300 },
        triRow([
          ["kid_friendly", "Good for children"],
          ["elderly_friendly", "Good for older travellers"],
          ["mobility_friendly", "Step-free / accessible"],
        ]),
        {
          kind: "row",
          key: "limits",
          fields: [
            { kind: "number", key: "min_age", label: "Minimum age", min: 0, max: 99, step: 1 },
            { kind: "number", key: "flight_buffer_hours", label: "No flying within (hours)", min: 0, max: 72, step: 1, hint: "e.g. after scuba diving" },
          ],
        },
        altNames,
        sameAs,
        ...editorialFields,
      ];
    case "guide":
      return [
        { kind: "text", key: "title", label: "Title", max: 160, required: true },
        { kind: "text", key: "category", label: "Category", max: 40, hint: "Short lowercase word, e.g. planning, permits, ferries." },
        { kind: "select", key: "primary_destination_id", label: "Main place or region", options: "regionsAndPlaces", empty: "None" },
        { kind: "checkboxes", key: "destination_ids", label: "Also about", options: "regionsAndPlaces" },
        ...editorialFields,
      ];
    case "itinerary":
      return [
        { kind: "text", key: "title", label: "Title", max: 160, required: true },
        {
          kind: "row",
          key: "shape",
          fields: [
            { kind: "select", key: "region_id", label: "Region", options: "regions", empty: "Choose…" },
            { kind: "number", key: "days", label: "Days", min: 1, max: 21, step: 1 },
            { kind: "select", key: "budget_level", label: "Budget", options: opts(E.budget_level), empty: "Any" },
          ],
        },
        { kind: "checkboxes", key: "traveller_types", label: "Good for", options: opts(E.traveller_type) },
        {
          kind: "row",
          key: "cost",
          fields: [
            { kind: "number", key: "est_cost_min_inr", label: "Estimated cost from (₹ per person)", min: 0, step: 100 },
            { kind: "number", key: "est_cost_max_inr", label: "Estimated cost to (₹ per person)", min: 0, step: 100 },
          ],
        },
        ...editorialFields,
      ];
    case "author":
      return [
        {
          kind: "row",
          key: "names",
          fields: [
            { kind: "text", key: "name", label: "Name", max: 100, required: true },
            { kind: "text", key: "slug", label: "Slug", max: 80, required: true, hint: "Profile address: /team/<slug>" },
          ],
        },
        {
          kind: "row",
          key: "role",
          fields: [
            { kind: "text", key: "job_title", label: "Job title", max: 120 },
            { kind: "text", key: "location", label: "Based in", max: 120 },
          ],
        },
        { kind: "strings", key: "credentials", label: "Credentials", itemLabel: "Credential", max: 10, itemMax: 200, hint: "Only real, checkable credentials (e.g. PADI Divemaster)." },
        sameAs,
        { kind: "boolean", key: "is_team", label: "This is a team byline (shown as an organisation, not a person)" },
        { kind: "boolean", key: "is_active", label: "Active (shown on the site)" },
      ];
  }
}

/* ---- fact blocks ------------------------------------------------------------ */

const items = (label: string, max = 20): FieldSpec[] => [
  { kind: "strings", key: "items", label, itemLabel: "Item", max, rows: 2, itemMax: 2000, hint: TODO_HINT },
];

const travelOptions: FieldSpec[] = [
  { kind: "text", key: "intro", label: "Introduction", rows: 3, max: 2000 },
  {
    kind: "objects",
    key: "options",
    label: "Options",
    itemLabel: "Option",
    max: 10,
    fields: [
      {
        kind: "row",
        key: "head",
        fields: [
          { kind: "select", key: "mode", label: "Mode", options: TRAVEL_MODES },
          { kind: "text", key: "title", label: "Title", max: 300, required: true },
        ],
      },
      { kind: "text", key: "text", label: "Details", rows: 3, max: 2000, required: true, hint: TODO_HINT },
    ],
  },
];

export const BLOCK_LABELS: Record<BlockType, string> = {
  quick_answer: "Quick answer",
  key_facts: "Key facts",
  best_time: "Best time to visit",
  how_to_reach: "How to reach",
  getting_around: "Getting around",
  where_to_stay: "Where to stay",
  what_to_expect: "What to expect",
  tips: "Tip box",
  key_takeaways: "Key takeaways",
  rich_text: "Rich text section",
  table: "Table",
  gallery: "Image gallery",
  map: "Map",
};

export const BLOCK_FIELDS: Record<BlockType, FieldSpec[]> = {
  quick_answer: [{ kind: "text", key: "text", label: "Answer", rows: 4, max: 2000, required: true, hint: TODO_HINT }],
  key_facts: [
    {
      kind: "objects",
      key: "rows",
      label: "Facts",
      itemLabel: "Fact",
      max: 20,
      fields: [
        {
          kind: "row",
          key: "fact",
          fields: [
            { kind: "text", key: "label", label: "Label", max: 80, required: true, placeholder: "Entry fee" },
            { kind: "text", key: "value", label: "Value", max: 300, required: true, placeholder: "TODO-VERIFY: check the official rate" },
          ],
        },
        { kind: "text", key: "note", label: "Note", max: 300 },
      ],
    },
  ],
  best_time: [
    { kind: "text", key: "summary", label: "Summary", rows: 3, max: 2000 },
    {
      kind: "objects",
      key: "months",
      label: "Month by month",
      itemLabel: "Month",
      max: 12,
      fields: [
        {
          kind: "row",
          key: "m",
          fields: [
            { kind: "select", key: "month", label: "Month", options: MONTH_OPTIONS, numeric: true },
            { kind: "select", key: "verdict", label: "Verdict", options: opts(VERDICTS), empty: "None" },
          ],
        },
        {
          kind: "row",
          key: "conditions",
          fields: [
            { kind: "text", key: "weather", label: "Weather", max: 300, required: true },
            { kind: "text", key: "crowds", label: "Crowds", max: 300, required: true },
            { kind: "text", key: "sea", label: "Sea", max: 300, required: true },
          ],
        },
      ],
    },
    { kind: "text", key: "todo", label: "Still to check", max: 300, hint: "Shown in drafts only, until the month-by-month data is verified." },
  ],
  how_to_reach: travelOptions,
  getting_around: travelOptions,
  where_to_stay: [
    { kind: "text", key: "intro", label: "Introduction", rows: 3, max: 2000 },
    {
      kind: "objects",
      key: "tiers",
      label: "By budget",
      itemLabel: "Budget level",
      max: 3,
      fields: [
        {
          kind: "row",
          key: "head",
          fields: [
            { kind: "select", key: "level", label: "Level", options: opts(["budget", "mid", "luxury"]) },
            { kind: "text", key: "areas", label: "Areas", max: 300, required: true },
          ],
        },
        { kind: "text", key: "text", label: "Details", rows: 3, max: 2000, required: true },
      ],
    },
  ],
  what_to_expect: items("What to expect"),
  tips: items("Tips"),
  key_takeaways: items("Takeaways", 8),
  rich_text: [{ kind: "doc", key: "doc", label: "Text", headings: [3, 4] }],
  table: [{ kind: "table", key: "table", label: "Table" }],
  gallery: [{ kind: "media", key: "mediaIds", label: "Images", max: 30, hint: "Every image needs real alt text. Prefer our own photos to stock." }],
  map: [],
};

/** Starting data for a new block of each type. */
export function emptyBlockData(type: BlockType): Record<string, unknown> {
  switch (type) {
    case "quick_answer":
      return { text: "" };
    case "key_facts":
      return { rows: [{ label: "", value: "" }] };
    case "best_time":
      return { summary: "", months: [] };
    case "how_to_reach":
    case "getting_around":
      return { intro: "", options: [{ mode: "ferry", title: "", text: "" }] };
    case "where_to_stay":
      return { intro: "", tiers: [] };
    case "what_to_expect":
    case "tips":
    case "key_takeaways":
      return { items: [""] };
    case "rich_text":
      return { doc: { type: "doc", content: [] } };
    case "table":
      return { caption: "", columns: ["", ""], rows: [["", ""]] };
    case "gallery":
      return { mediaIds: [] };
    case "map":
      return {};
  }
}

export const BLOCK_HINTS: Partial<Record<BlockType, string>> = {
  map: "Shows a map from the page's coordinates (Details tab). Pages with coordinates already show a map, so this block needs no settings.",
  tips: "Shown as a tip box with a light-bulb icon.",
  quick_answer: "Most pages use the Quick answer field in Details instead; this block is for pages that need a longer answer.",
};

/** The value keys a list of fields edits (rows are flattened; the table edits caption, columns and rows). */
export function fieldKeys(fields: readonly FieldSpec[]): string[] {
  return fields.flatMap((f) => (f.kind === "row" ? fieldKeys(f.fields) : f.kind === "table" ? ["caption", "columns", "rows"] : [f.key]));
}

/** Only the keys the fields edit (the server schemas reject anything else). */
export function pickFields(fields: readonly FieldSpec[], value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(fieldKeys(fields).map((k) => [k, value[k] ?? null]));
}
