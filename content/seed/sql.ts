/**
 * Turns the typed content seed into SQL statements.
 *
 * Why SQL text instead of a client library: the same statements run through
 * postgres.js (scripts/db.mts), PGlite (tests) and pasted SQL (Supabase SQL
 * editor / MCP), with no driver-specific array or JSON parameter handling.
 * Every value is escaped by the helpers below; slugs and enum values are also
 * validated by validateSeed() before any SQL is built.
 *
 * Each entity is one statement: insert the row `on conflict do nothing` and,
 * only if it was new, insert its blocks, FAQs, tags and links in the same
 * statement (data-modifying CTEs). Re-running is therefore idempotent and
 * never overwrites or duplicates what editors have changed. Each statement
 * returns one row: { entity, inserted } (inserted = 0 or 1).
 */
import type { DestinationSeed, BlockSeed, ContentSeed, FaqSeed } from "./types";

/* ---- literal helpers ---------------------------------------------------- */

export function lit(value: string | null | undefined): string {
  if (value == null) return "null";
  if (value.includes("\0")) throw new Error("NUL character in seed value");
  return `'${value.replace(/'/g, "''")}'`;
}
const json = (value: unknown) => `${lit(JSON.stringify(value))}::jsonb`;
const jsonOrNull = (value: unknown) => (value == null ? "null::jsonb" : json(value));
const bool = (value: boolean | null | undefined) => (value == null ? "null" : value ? "true" : "false");
const int = (value: number) => {
  if (!Number.isInteger(value)) throw new Error(`Not an integer: ${value}`);
  return String(value);
};
const arr = (values: readonly string[] | undefined, type: string) =>
  values && values.length > 0 ? `array[${values.map(lit).join(", ")}]::${type}[]` : `'{}'::${type}[]`;

/* ---- id resolvers (SQL sub-selects by natural key) ---------------------- */

/** Destination id from its full slug path, e.g. ["india", "andaman-and-nicobar-islands", "havelock-island"]. */
export function destinationIdSql(path: readonly string[]): string {
  let expr = "";
  path.forEach((slug, i) => {
    const parent = i === 0 ? "parent_id is null" : `parent_id = ${expr}`;
    expr = `(select id from public.destinations where ${parent} and slug = ${lit(slug)})`;
  });
  return expr;
}
/** Places have globally unique slugs (destinations_place_slug_key). */
const placeId = (slug: string) => `(select id from public.destinations where kind = 'place' and slug = ${lit(slug)})`;
/** Region or place by slug (used for guide/itinerary links). */
const regionOrPlaceId = (slug: string) =>
  `(select id from public.destinations where kind in ('region', 'place') and slug = ${lit(slug)} order by kind limit 1)`;
const authorId = (slug: string) => `(select id from public.authors where slug = ${lit(slug)})`;

/** "slug" = attraction, "place/slug" = activity. */
export function poiIdSql(ref: string): string {
  const [first, second] = ref.split("/");
  return second
    ? `(select id from public.pois where kind = 'activity' and destination_id = ${placeId(first!)} and slug = ${lit(second)})`
    : `(select id from public.pois where kind = 'attraction' and slug = ${lit(first!)})`;
}

/** "from>to" or "from>to:mode"; without a mode, the first mode in enum order (government ferry first). */
export function transferIdSql(ref: string): string {
  const [ends, mode] = ref.split(":");
  const [from, to] = ends!.split(">");
  const modeFilter = mode ? ` and mode = ${lit(mode)}` : "";
  return `(select id from public.transfer_routes where from_destination_id = ${placeId(from!)} and to_destination_id = ${placeId(to!)}${modeFilter} order by mode limit 1)`;
}

/* ---- child rows --------------------------------------------------------- */

type Owner = "destination_id" | "poi_id" | "guide_id" | "itinerary_template_id";

function childCtes(owner: Owner, tagTable: string, tagOwner: string, e: {
  blocks?: BlockSeed[];
  faqs?: FaqSeed[];
  tags?: string[];
}): string[] {
  const ctes: string[] = [];
  if (e.blocks?.length) {
    const rows = e.blocks.map((b, i) => ({
      block_type: b.type,
      position: i,
      heading: b.heading ?? null,
      data: b.data,
      sources: b.sources ?? [],
    }));
    ctes.push(`blocks as (
  insert into public.content_blocks (${owner}, block_type, position, heading, data, sources)
  select ins.id, b.block_type::public.block_type, b.position, b.heading, b.data, b.sources
  from ins cross join jsonb_to_recordset(${json(rows)})
    as b(block_type text, position smallint, heading text, data jsonb, sources jsonb)
)`);
  }
  if (e.faqs?.length) {
    const rows = e.faqs.map((f, i) => ({ question: f.question, answer: f.answer, position: i }));
    ctes.push(`faqs as (
  insert into public.faqs (${owner}, question, answer, position)
  select ins.id, f.question, f.answer, f.position
  from ins cross join jsonb_to_recordset(${json(rows)}) as f(question text, answer text, position smallint)
)`);
  }
  if (e.tags?.length) {
    ctes.push(`tags as (
  insert into public.${tagTable} (${tagOwner}, tag_id)
  select ins.id, t.id from ins join public.tags t on t.slug = any(${arr(e.tags, "text")})
)`);
  }
  return ctes;
}

function statement(entity: string, insert: string, ctes: string[]): string {
  return `with ins as (
${insert}
)${ctes.map((c) => `,\n${c}`).join("")}
select ${lit(entity)} as entity, (select count(*) from ins)::int as inserted`;
}

/* ---- per entity --------------------------------------------------------- */

function destinationStatements(node: DestinationSeed, parentPath: string[], author: string, out: string[]) {
  const path = [...parentPath, node.slug];
  const parent = parentPath.length ? destinationIdSql(parentPath) : "null";
  const insert = `  insert into public.destinations
    (kind, parent_id, slug, name, display_name, alt_names, iso_code, sort_order,
     summary, quick_answer, body, sources, author_id, status)
  values (${lit(node.kind)}, ${parent}, ${lit(node.slug)}, ${lit(node.name)}, ${lit(node.displayName)},
    ${arr(node.altNames, "text")}, ${lit(node.isoCode)}, ${int(node.sortOrder ?? 0)},
    ${lit(node.summary)}, ${lit(node.quickAnswer)}, ${jsonOrNull(node.body)}, ${json(node.sources ?? [])},
    ${authorId(author)}, 'draft')
  on conflict do nothing
  returning id`;
  out.push(statement("destinations", insert, childCtes("destination_id", "destination_tags", "destination_id", node)));
  for (const child of node.children ?? []) destinationStatements(child, path, author, out);
}

/** All statements, in dependency order. */
export function buildSeedStatements(seed: ContentSeed, opts: { publish?: boolean } = {}): string[] {
  const out: string[] = [];
  const author = seed.defaultAuthor;

  for (const a of seed.authors) {
    out.push(
      statement(
        "authors",
        `  insert into public.authors (slug, name, is_team, job_title, credentials, bio, location)
  values (${lit(a.slug)}, ${lit(a.name)}, ${bool(a.isTeam ?? false)}, ${lit(a.jobTitle)},
    ${arr(a.credentials, "text")}, ${jsonOrNull(a.bio)}, ${lit(a.location)})
  on conflict (slug) do nothing
  returning id`,
        [],
      ),
    );
  }

  destinationStatements(seed.destinations, [], author, out);

  for (const p of seed.pois) {
    const insert = `  insert into public.pois
    (kind, category, destination_id, slug, name, display_name, alt_names, area, best_time_of_day,
     requires_swimming, summary, quick_answer, body, sources, author_id, status)
  values (${lit(p.kind)}, ${lit(p.category)}, ${placeId(p.place)}, ${lit(p.slug)}, ${lit(p.name)},
    ${lit(p.displayName)}, ${arr(p.altNames, "text")}, ${lit(p.area)}, ${arr(p.bestTimeOfDay, "public.time_of_day")},
    ${bool(p.requiresSwimming)}, ${lit(p.summary)}, ${lit(p.quickAnswer)}, ${jsonOrNull(p.body)},
    ${json(p.sources ?? [])}, ${authorId(author)}, 'draft')
  on conflict do nothing
  returning id`;
    out.push(statement("pois", insert, childCtes("poi_id", "poi_tags", "poi_id", p)));
  }

  // transfer_routes has no natural unique key, so "insert if missing".
  for (const t of seed.transfers) {
    const from = placeId(t.from);
    const to = placeId(t.to);
    const insert = `  insert into public.transfer_routes (from_destination_id, to_destination_id, mode, notes, status)
  select ${from}, ${to}, ${lit(t.mode)}, ${lit(t.notes)}, 'draft'
  where not exists (
    select 1 from public.transfer_routes
    where from_destination_id = ${from} and to_destination_id = ${to} and mode = ${lit(t.mode)})
  returning id`;
    out.push(statement("transfers", insert, []));
  }

  for (const g of seed.guides) {
    const insert = `  insert into public.guides
    (slug, title, category, primary_destination_id, summary, quick_answer, body, sources, author_id, status)
  values (${lit(g.slug)}, ${lit(g.title)}, ${lit(g.category)},
    ${g.primaryDestination ? regionOrPlaceId(g.primaryDestination) : "null"},
    ${lit(g.summary)}, ${lit(g.quickAnswer)}, ${jsonOrNull(g.body)}, ${json(g.sources ?? [])},
    ${authorId(author)}, 'draft')
  on conflict (slug) do nothing
  returning id`;
    const ctes = childCtes("guide_id", "guide_tags", "guide_id", g);
    const linked = [...new Set([g.primaryDestination, ...(g.destinations ?? [])].filter(Boolean) as string[])];
    if (linked.length) {
      ctes.push(`links as (
  insert into public.guide_destinations (guide_id, destination_id)
  select ins.id, d.id from ins cross join (values ${linked.map((s) => `(${regionOrPlaceId(s)})`).join(", ")}) as d(id)
  where d.id is not null
)`);
    }
    out.push(statement("guides", insert, ctes));
  }

  for (const it of seed.itineraries) {
    const insert = `  insert into public.itinerary_templates
    (slug, title, region_id, days, traveller_types, budget_level, summary, quick_answer, body, sources,
     author_id, status)
  values (${lit(it.slug)}, ${lit(it.title)}, ${regionOrPlaceId(it.region)}, ${int(it.days)},
    ${arr(it.travellerTypes, "public.traveller_type")}, ${it.budgetLevel ? `${lit(it.budgetLevel)}::public.budget_level` : "null"},
    ${lit(it.summary)}, ${lit(it.quickAnswer)}, ${jsonOrNull(it.body)}, ${json(it.sources ?? [])},
    ${authorId(author)}, 'draft')
  on conflict (slug) do nothing
  returning id`;
    const ctes = childCtes("itinerary_template_id", "itinerary_template_tags", "itinerary_template_id", it);
    // Position counts within each (day, slot), in seed order.
    const counters = new Map<string, number>();
    const values = it.items.map((item) => {
      const key = `${item.day}:${item.slot}`;
      const position = counters.get(key) ?? 0;
      counters.set(key, position + 1);
      return `(${int(item.day)}::smallint, ${lit(item.slot)}::public.day_slot, ${int(position)}::smallint,
      ${item.poi ? poiIdSql(item.poi) : "null"}::uuid, ${item.transfer ? transferIdSql(item.transfer) : "null"}::uuid,
      ${lit(item.title)}::text, ${lit(item.notes)}::text)`;
    });
    ctes.push(`items as (
  insert into public.itinerary_template_items
    (template_id, day, slot, position, poi_id, transfer_route_id, custom_title, notes)
  select ins.id, v.day, v.slot, v.position, v.poi_id, v.transfer_id, v.title, v.notes
  from ins cross join (values
    ${values.join(",\n    ")}
  ) as v(day, slot, position, poi_id, transfer_id, title, notes)
)`);
    out.push(statement("itineraries", insert, ctes));
  }

  if (opts.publish) out.push(...publishStatements(seed));
  return out;
}

/**
 * Publish the seeded drafts (dev/preview projects only: the content is full
 * of TODO-VERIFY placeholders). Only rows still in 'draft' change, so pages an
 * editor has archived or sent to review are left alone.
 */
function publishStatements(seed: ContentSeed): string[] {
  const destSlugs: string[] = [];
  const walk = (n: DestinationSeed) => {
    destSlugs.push(n.slug);
    n.children?.forEach(walk);
  };
  walk(seed.destinations);
  const attractions = seed.pois.filter((p) => p.kind === "attraction").map((p) => p.slug);
  const activities = seed.pois.filter((p) => p.kind === "activity");
  const activityMatch = activities.length
    ? activities.map((a) => `(kind = 'activity' and destination_id = ${placeId(a.place)} and slug = ${lit(a.slug)})`).join("\n      or ")
    : "false";
  const transferFrom = [...new Set(seed.transfers.map((t) => t.from))];

  // One statement each (PGlite's extended protocol runs one statement per call).
  const publish = (table: string, where: string) => `with u as (
  update public.${table} set status = 'published'
  where status = 'draft' and (${where})
  returning id
)
select 'published' as entity, (select count(*) from u)::int as inserted`;

  return [
    publish("destinations", `slug = any(${arr(destSlugs, "text")})`),
    publish("pois", `(kind = 'attraction' and slug = any(${arr(attractions, "text")}))\n      or ${activityMatch}`),
    publish(
      "transfer_routes",
      `from_destination_id in (select id from public.destinations where kind = 'place' and slug = any(${arr(transferFrom, "text")}))`,
    ),
    publish("guides", `slug = any(${arr(seed.guides.map((g) => g.slug), "text")})`),
    publish("itinerary_templates", `slug = any(${arr(seed.itineraries.map((i) => i.slug), "text")})`),
  ];
}
