import Image from "next/image";
import Link from "next/link";
import { CalendarDays, Clock, IndianRupee, MapPin, Plus, Star } from "lucide-react";
import type { IndexDestination, IndexEntry, IndexGuide, IndexItinerary, IndexPoi } from "@/lib/data/index-types";
import { publicText } from "@/lib/content/todo";
import { formatDuration, formatPriceRange } from "@/lib/format";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

/*
 * Cards for lists and related links. Rating, duration and price appear only
 * when they come from data (reviews, verified POI fields); nothing is filled in.
 */

const CATEGORY_LABEL: Partial<Record<IndexPoi["category"], string>> = {
  beach: "Beach",
  museum: "Museum",
  historical_site: "Historical site",
  viewpoint: "Viewpoint",
  island: "Island",
  nature: "Nature",
  wildlife: "Wildlife",
  cave: "Cave",
  waterfall: "Waterfall",
  park: "Park",
  market: "Market",
  water_sport: "Water sport",
  dive: "Diving",
  snorkel: "Snorkelling",
  trek: "Trek",
  cruise: "Boat ride",
  show: "Show",
};

export const categoryLabel = (c: IndexPoi["category"]) => CATEGORY_LABEL[c] ?? "Things to do";

function CardImage({ entry }: { entry: IndexEntry }) {
  if (!entry.image) {
    return <div className="aspect-[16/9] bg-gradient-to-br from-lagoon-50 to-sand" aria-hidden />;
  }
  return (
    <Image
      src={entry.image.url}
      alt={entry.image.alt}
      width={640}
      height={360}
      sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
      className="aspect-[16/9] w-full object-cover"
    />
  );
}

function Rating({ rating }: { rating: { count: number; average: number | null } | null }) {
  if (!rating || rating.average == null) return null;
  return (
    <span className="inline-flex items-center gap-1">
      <Star className="size-3.5 fill-coral text-coral" aria-hidden />
      <span className="font-semibold text-ink">{rating.average.toFixed(1)}</span>
      <span>({rating.count} {rating.count === 1 ? "review" : "reviews"})</span>
    </span>
  );
}

const cardClass =
  "group relative flex h-full flex-col overflow-hidden rounded-xl border bg-white transition-colors hover:border-lagoon focus-within:border-lagoon";

export function PoiCard({ poi, showAdd = true }: { poi: IndexPoi; showAdd?: boolean }) {
  const duration = formatDuration(poi.durationMin, poi.durationMax);
  const price = formatPriceRange(poi.priceMin, poi.priceMax);
  return (
    <article className={cardClass}>
      <CardImage entry={poi} />
      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs font-semibold tracking-wide text-lagoon-700 uppercase">{categoryLabel(poi.category)}</p>
        <h3 className="mt-1 font-heading text-lg font-semibold">
          <Link href={poi.url} className="after:absolute after:inset-0 hover:underline focus:outline-none">
            {poi.label}
          </Link>
        </h3>
        {publicText(poi.summary) && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{publicText(poi.summary)}</p>}
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <Rating rating={poi.rating} />
          {duration && (
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" aria-hidden /> {duration}
            </span>
          )}
          {price && (
            <span className="inline-flex items-center gap-1">
              <IndianRupee className="size-3.5" aria-hidden /> {price}
            </span>
          )}
        </div>
        {showAdd && (
          <div className="relative z-10 mt-auto pt-4">
            {/* Progressive enhancement: the builder (Phase 4) reads ?add=<poi id>. */}
            <Link
              href={`${routes.itineraryBuilder}?add=${poi.id}`}
              className="inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold text-lagoon-700 hover:bg-lagoon-50"
              aria-label={`Add to itinerary: ${poi.name}`}
            >
              <Plus className="size-3.5" aria-hidden /> Add to itinerary
            </Link>
          </div>
        )}
      </div>
    </article>
  );
}

export function PlaceCard({ place }: { place: IndexDestination }) {
  return (
    <article className={cardClass}>
      <CardImage entry={place} />
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-heading text-lg font-semibold">
          <Link href={place.url} className="after:absolute after:inset-0 hover:underline focus:outline-none">
            {place.label}
          </Link>
        </h3>
        {publicText(place.summary) && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{publicText(place.summary)}</p>}
        <div className="mt-3 text-xs text-muted-foreground">
          <Rating rating={place.rating} />
        </div>
      </div>
    </article>
  );
}

export function GuideCard({ guide }: { guide: IndexGuide }) {
  return (
    <article className={cardClass}>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs font-semibold tracking-wide text-lagoon-700 uppercase">Guide</p>
        <h3 className="mt-1 font-heading text-lg font-semibold">
          <Link href={guide.url} className="after:absolute after:inset-0 hover:underline focus:outline-none">
            {guide.title}
          </Link>
        </h3>
        {publicText(guide.summary) && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{publicText(guide.summary)}</p>}
      </div>
    </article>
  );
}

export function ItineraryCard({ itinerary, placeNames }: { itinerary: IndexItinerary; placeNames?: string[] }) {
  return (
    <article className={cardClass}>
      <CardImage entry={itinerary} />
      <div className="flex flex-1 flex-col p-4">
        <p className="inline-flex items-center gap-1 text-xs font-semibold tracking-wide text-lagoon-700 uppercase">
          <CalendarDays className="size-3.5" aria-hidden /> {itinerary.days} {itinerary.days === 1 ? "day" : "days"}
        </p>
        <h3 className="mt-1 font-heading text-lg font-semibold">
          <Link href={itinerary.url} className="after:absolute after:inset-0 hover:underline focus:outline-none">
            {itinerary.title}
          </Link>
        </h3>
        {placeNames && placeNames.length > 0 && (
          <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden /> {placeNames.join(" · ")}
          </p>
        )}
        {publicText(itinerary.summary) && (
          <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{publicText(itinerary.summary)}</p>
        )}
      </div>
    </article>
  );
}

export function EntryCard({ entry, placeNames }: { entry: IndexEntry; placeNames?: (ids: string[]) => string[] }) {
  switch (entry.type) {
    case "poi":
      return <PoiCard poi={entry} showAdd={false} />;
    case "destination":
      return <PlaceCard place={entry} />;
    case "guide":
      return <GuideCard guide={entry} />;
    case "itinerary":
      return <ItineraryCard itinerary={entry} placeNames={placeNames?.(entry.placeIds)} />;
  }
}

export function CardGrid({ children, columns = 3 }: { children: React.ReactNode; columns?: 2 | 3 | 4 }) {
  return (
    <ul
      className={cn(
        "grid gap-4 sm:grid-cols-2 [&>li]:relative",
        columns === 3 && "lg:grid-cols-3",
        columns === 4 && "lg:grid-cols-4",
      )}
    >
      {children}
    </ul>
  );
}
