import Image from "next/image";
import { Car, CheckCircle2, Footprints, Lightbulb, Plane, Sailboat, Ship, type LucideIcon } from "lucide-react";
import type { BlockData, BlockImage, BlockType, ContentBlock, Source } from "@/lib/content/blocks";
import { isShown } from "@/lib/content/todo";
import { blockIsShown, shownItems, shownRows } from "@/lib/content/visible";
import { monthLong } from "@/lib/format";
import { cn } from "@/lib/utils";
import { LastVerified } from "./last-verified";
import { RichText } from "./rich-text";
import { Section } from "./section";
import { TodoText } from "./todo-text";

/*
 * Server renderers for fact blocks (content_blocks). Facts are tables and
 * lists (easy for people and AI engines to extract), every block shows its
 * "Last verified" date and its sources.
 */

const DEFAULT_HEADINGS: Record<BlockType, string> = {
  quick_answer: "Quick answer",
  key_facts: "Key facts at a glance",
  best_time: "When is the best time to visit?",
  how_to_reach: "How do I get there?",
  getting_around: "How do I get around?",
  where_to_stay: "Where should I stay?",
  what_to_expect: "What to expect",
  tips: "Tips",
  key_takeaways: "Key takeaways",
  rich_text: "More information",
  table: "Details",
  gallery: "Photos",
  map: "Map",
};

export function KeyFactsTable({ data, caption }: { data: BlockData<"key_facts">; caption?: string }) {
  const rows = shownRows(data.rows);
  return (
    <div className="overflow-hidden rounded-xl border">
      <table className="w-full text-left text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <tbody className="divide-y">
          {rows.map((row, i) => (
            <tr key={i} className="align-top">
              <th scope="row" className="w-2/5 bg-sand/60 px-4 py-3 font-semibold text-ink sm:w-1/3">
                {row.label}
              </th>
              <td className="px-4 py-3">
                <TodoText value={row.value} />
                {row.note && isShown(row.note) && (
                  <span className="mt-1 block text-xs text-muted-foreground">
                    <TodoText value={row.note} />
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const VERDICT_STYLE = {
  great: "bg-success/10 text-success",
  good: "bg-lagoon-50 text-lagoon-700",
  mixed: "bg-warning/10 text-warning",
  avoid: "bg-destructive/10 text-destructive",
} as const;

function BestTime({ data }: { data: BlockData<"best_time"> }) {
  return (
    <div className="space-y-4">
      {data.summary && (
        <p className="max-w-prose">
          <TodoText value={data.summary} />
        </p>
      )}
      {data.months.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="bg-sand/60 text-ink">
              <tr>
                <th scope="col" className="px-4 py-3">Month</th>
                <th scope="col" className="px-4 py-3">Weather</th>
                <th scope="col" className="px-4 py-3">Crowds</th>
                <th scope="col" className="px-4 py-3">Sea conditions</th>
                <th scope="col" className="px-4 py-3">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.months.map((m) => (
                <tr key={m.month}>
                  <th scope="row" className="px-4 py-3 font-semibold">{monthLong(m.month)}</th>
                  <td className="px-4 py-3"><TodoText value={m.weather} /></td>
                  <td className="px-4 py-3"><TodoText value={m.crowds} /></td>
                  <td className="px-4 py-3"><TodoText value={m.sea} /></td>
                  <td className="px-4 py-3">
                    {m.verdict && (
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold capitalize", VERDICT_STYLE[m.verdict])}>
                        {m.verdict}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        data.todo && (
          <p>
            <TodoText value={data.todo} />
          </p>
        )
      )}
    </div>
  );
}

const MODE_ICON: Record<BlockData<"how_to_reach">["options"][number]["mode"], LucideIcon> = {
  flight: Plane,
  ferry: Ship,
  road: Car,
  boat: Sailboat,
  walk: Footprints,
  other: Car,
};

function TravelOptions({ data }: { data: BlockData<"how_to_reach"> | BlockData<"getting_around"> }) {
  const options = data.options.filter((o) => isShown(o.text));
  return (
    <div className="space-y-4">
      {data.intro && isShown(data.intro) && (
        <p className="max-w-prose">
          <TodoText value={data.intro} />
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {options.map((o, i) => {
          const Icon = MODE_ICON[o.mode];
          return (
            <li key={i} className="flex gap-3 rounded-xl border p-4">
              <Icon className="mt-0.5 size-5 shrink-0 text-lagoon" aria-hidden />
              <div>
                <h3 className="font-semibold">{o.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  <TodoText value={o.text} />
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const TIER_LABEL = { budget: "Budget", mid: "Mid-range", luxury: "Luxury" } as const;

/** Area-wise stays. `data-affiliate-slot` marks where a hotel provider widget plugs in (Phase 6). */
function WhereToStay({ data }: { data: BlockData<"where_to_stay"> }) {
  const tiers = data.tiers.filter((t) => isShown(t.text) || isShown(t.areas));
  return (
    <div className="space-y-4">
      {data.intro && isShown(data.intro) && (
        <p className="max-w-prose">
          <TodoText value={data.intro} />
        </p>
      )}
      <ul className="grid gap-3 md:grid-cols-3">
        {tiers.map((t) => (
          <li key={t.level} className="rounded-xl border bg-white p-4" data-affiliate-slot={t.level}>
            <h3 className="font-semibold">{TIER_LABEL[t.level]}</h3>
            {isShown(t.areas) && (
              <p className="mt-1 text-sm font-medium text-lagoon-700">
                <TodoText value={t.areas} />
              </p>
            )}
            <p className="mt-2 text-sm text-muted-foreground">
              <TodoText value={t.text} />
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Index keys throughout: React keys are serialised into the page payload, so
// a key made from editable text would publish any TODO-VERIFY note in it.
function ItemList({ items, icon: Icon }: { items: string[]; icon: LucideIcon }) {
  return (
    <ul className="max-w-prose space-y-2">
      {shownItems(items).map((item, i) => (
        <li key={i} className="flex gap-2">
          <Icon className="mt-1 size-4 shrink-0 text-lagoon" aria-hidden />
          <span>
            <TodoText value={item} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function KeyTakeaways({ data, title }: { data: BlockData<"key_takeaways">; title?: string }) {
  return (
    <aside aria-label={title ?? "Key takeaways"} className="rounded-2xl border border-lagoon/30 bg-lagoon-50 p-5">
      <p className="font-heading font-semibold text-lagoon-700">{title ?? "Key takeaways"}</p>
      <div className="mt-3">
        <ItemList items={data.items} icon={CheckCircle2} />
      </div>
    </aside>
  );
}

function TableBlock({ data }: { data: BlockData<"table"> }) {
  const rows = data.rows.filter((row) => row.slice(1).some(isShown));
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-left text-sm">
        {data.caption && (
          <caption className="caption-bottom px-4 py-2 text-left text-xs text-muted-foreground">
            <TodoText value={data.caption} />
          </caption>
        )}
        <thead className="bg-sand/60 text-ink">
          <tr>
            {data.columns.map((c, i) => (
              <th key={i} scope="col" className="px-4 py-3">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="px-4 py-3 font-semibold">
                    <TodoText value={cell} />
                  </th>
                ) : (
                  <td key={j} className="px-4 py-3">
                    {isShown(cell) ? <TodoText value={cell} /> : <span aria-label="Not available">–</span>}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SourcesNote({ sources }: { sources: Source[] }) {
  if (sources.length === 0) return null;
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      Sources:{" "}
      {sources.map((s, i) => (
        <span key={s.url}>
          {i > 0 && ", "}
          <a href={s.url} rel="noopener noreferrer nofollow" target="_blank" className="underline underline-offset-2">
            {s.title}
          </a>
        </span>
      ))}
    </p>
  );
}

/** The body of a block, without heading. */
export function BlockBody({ block }: { block: ContentBlock }) {
  switch (block.type) {
    case "quick_answer":
      return (
        <p className="max-w-prose">
          <TodoText value={block.data.text} />
        </p>
      );
    case "key_facts":
      return <KeyFactsTable data={block.data} caption={block.heading ?? undefined} />;
    case "best_time":
      return <BestTime data={block.data} />;
    case "how_to_reach":
    case "getting_around":
      return <TravelOptions data={block.data} />;
    case "where_to_stay":
      return <WhereToStay data={block.data} />;
    case "what_to_expect":
      return <ItemList items={block.data.items} icon={CheckCircle2} />;
    case "tips":
      return <ItemList items={block.data.items} icon={Lightbulb} />;
    case "key_takeaways":
      return <KeyTakeaways data={block.data} />;
    case "rich_text":
      return <RichText doc={block.data.doc} />;
    case "table":
      return <TableBlock data={block.data} />;
    case "gallery":
      return <GalleryGrid images={block.images ?? []} />;
    case "map":
      return null;
  }
}

/** Editorial photos in a responsive grid, each with its caption and credit. */
export function GalleryGrid({ images }: { images: readonly BlockImage[] }) {
  if (!images.length) return null;
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {images.map((img) => (
        <li key={img.id}>
          <figure>
            <Image
              src={img.url}
              alt={img.alt}
              width={img.width ?? 1200}
              height={img.height ?? 800}
              sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw"
              className="aspect-[4/3] w-full rounded-xl object-cover"
            />
            {img.caption || img.credit ? (
              <figcaption className="mt-1.5 text-sm text-muted-foreground">
                {img.caption}
                {img.caption && img.credit ? " " : null}
                {img.credit ? <span className="text-xs">Photo: {img.credit}</span> : null}
              </figcaption>
            ) : null}
          </figure>
        </li>
      ))}
    </ul>
  );
}

/** A block as a page section: question heading, body, last verified, sources. */
export function BlockSection({
  block,
  title,
  className,
  level,
}: {
  block: ContentBlock;
  title?: string;
  className?: string;
  level?: 2 | 3;
}) {
  if (!blockIsShown(block)) return null;
  return (
    <Section title={title ?? block.heading ?? DEFAULT_HEADINGS[block.type]} className={className} level={level}>
      <BlockBody block={block} />
      <LastVerified verifiedAt={block.verifiedAt} />
      <SourcesNote sources={block.sources} />
    </Section>
  );
}
