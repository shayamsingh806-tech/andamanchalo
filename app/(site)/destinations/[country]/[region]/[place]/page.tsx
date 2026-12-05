import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Wand2 } from "lucide-react";
import { AuthorBox } from "@/components/content/author-box";
import { BlockSection } from "@/components/content/blocks";
import { CardGrid, ItineraryCard, PoiCard } from "@/components/content/cards";
import { ContentLayout } from "@/components/content/content-layout";
import { FaqSection } from "@/components/content/faq-section";
import { PlacesMap } from "@/components/content/places-map";
import { QuickAnswer } from "@/components/content/quick-answer";
import { RelatedLinks } from "@/components/content/related-links";
import { ReviewsSummary } from "@/components/content/reviews-summary";
import { TravellerPhotos } from "@/components/content/traveller-photos";
import { StoryTeasers } from "@/components/stories/story-teasers";
import { RichText } from "@/components/content/rich-text";
import { Section } from "@/components/content/section";
import { SourcesList } from "@/components/content/sources-list";
import { StickyCta } from "@/components/content/sticky-cta";
import { HotelPrices } from "@/components/providers/hotel-prices";
import { TransferList } from "@/components/content/transfer-list";
import { JsonLd } from "@/components/seo/json-ld";
import { findBlock, type BlockType } from "@/lib/content/blocks";
import { allSources, NEVER_SECTION, otherBlocks } from "@/lib/content/page-parts";
import { blockIsShown } from "@/lib/content/visible";
import { getContentIndex } from "@/lib/data/content-index";
import {
  ancestors,
  destinationCrumbs,
  findDestination,
  placeNamer,
  poisOf,
  redirectOrNotFound,
} from "@/lib/data/lookup";
import { routeParams } from "@/lib/data/route-params";
import { getDestinationPage, getRatingSummary, getTransfersFor } from "@/lib/data/pages";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { touristDestinationJsonLd } from "@/lib/seo/jsonld";
import { contentYear, NOT_FOUND_METADATA, pageMetadata, pickDescription } from "@/lib/seo/metadata";

/*
 * Place page (spec §4): the core SEO template. Sections follow the spec's
 * block order exactly; each is fed from the database and hides itself when
 * there is nothing verified to show (production) or flags what is missing
 * (development).
 */

export const ensureStatic = "navigation";
/*
 * Every part of this page depends on the URL, so there is no shared App
 * Shell worth prefetching. Reading params inside <Suspense> would satisfy
 * instant-navigation validation, but React then ships the content in a hidden
 * streamed segment and visitors without JavaScript see only the fallback.
 * The page stays fully prerendered (ensureStatic), and notFound/redirect keep
 * real 404/308 status codes.
 */
export const instant = false;

type Params = { country: string; region: string; place: string };

export async function generateStaticParams(): Promise<Params[]> {
  return routeParams.place();
}

async function load(params: Promise<Params>) {
  const { country, region, place } = await params;
  const index = await getContentIndex();
  const entry = findDestination(index, [country, region, place]);
  const path = routes.destination([country, region, place]);
  if (!entry || entry.kind !== "place") return { index, path, entry: null, page: null };
  return { index, path, entry, page: await getDestinationPage(entry.id) };
}

const h1For = (label: string, updatedAt: string) =>
  `${label} Travel Guide ${contentYear(updatedAt)}: Things to Do, Best Time & Tips`;

export async function generateMetadata({ params }: PageProps<"/destinations/[country]/[region]/[place]">): Promise<Metadata> {
  const { entry, page } = await load(params);
  if (!entry || !page) return NOT_FOUND_METADATA;
  return pageMetadata({
    title: `${entry.name} Travel Guide ${contentYear(page.updatedAt)}: Things to Do & Best Time`,
    seoTitle: page.seoTitle,
    description: pickDescription(page.seoDescription, page.quickAnswer, page.summary),
    path: entry.url,
    canonicalPath: page.canonicalPath,
    noindex: page.noindex,
    modifiedAt: page.updatedAt,
  });
}

/** Blocks this template places in fixed positions; anything else goes after "Where to stay". */
const PLACED: BlockType[] = [...NEVER_SECTION, "key_facts", "best_time", "how_to_reach", "getting_around", "where_to_stay"];

export default async function PlacePage({ params }: PageProps<"/destinations/[country]/[region]/[place]">) {
  const { index, path, entry, page } = await load(params);
  if (!entry || !page) return redirectOrNotFound(path);

  const [transfers, rating] = await Promise.all([getTransfersFor(entry.id), getRatingSummary("destination", entry.id)]);
  const region = ancestors(index, entry).find((d) => d.kind === "region") ?? null;
  const pois = poisOf(index, entry.id);
  const itineraries = index.itineraries.filter((i) => i.placeIds.includes(entry.id)).sort((a, b) => a.days - b.days);
  const names = new Map(index.destinations.map((d) => [d.id, d.label]));
  // Only routes whose both ends are published pages, grouped by the other
  // place (in site order), outbound before return, then by mode.
  const sortOrder = new Map(index.destinations.map((d) => [d.id, d.sortOrder]));
  const otherEnd = (t: (typeof transfers)[number]) => (t.fromId === entry.id ? t.toId : t.fromId);
  const connections = transfers
    .filter((t) => names.has(t.fromId) && names.has(t.toId))
    .sort(
      (a, b) =>
        (sortOrder.get(otherEnd(a)) ?? 0) - (sortOrder.get(otherEnd(b)) ?? 0) ||
        otherEnd(a).localeCompare(otherEnd(b)) ||
        Number(a.toId === entry.id) - Number(b.toId === entry.id) ||
        a.mode.localeCompare(b.mode),
    );
  const placeNames = placeNamer(index);

  const keyFacts = findBlock(page.blocks, "key_facts");
  const bestTime = findBlock(page.blocks, "best_time");
  const reach = findBlock(page.blocks, "how_to_reach");
  const around = findBlock(page.blocks, "getting_around");
  const stay = findBlock(page.blocks, "where_to_stay");
  const hasTravel = Boolean((reach && blockIsShown(reach)) || (around && blockIsShown(around)) || connections.length);

  return (
    <ContentLayout
      crumbs={destinationCrumbs(index, entry)}
      eyebrow={region?.name}
      title={h1For(entry.label, page.updatedAt)}
      meta={
        <>
          Updated <time dateTime={page.updatedAt}>{formatDate(page.updatedAt)}</time>
          {page.author && <> · By {page.author.name}</>}
        </>
      }
      hero={page.hero}
      sidebar={<StickyCta context={entry.name} plannerQuery={`place=${entry.slug}`} />}
    >
      {/* 2. Quick answer */}
      <QuickAnswer text={page.quickAnswer} question={`Is ${entry.name} worth visiting and what is it known for?`} />

      {/* 3. Key facts */}
      {keyFacts && <BlockSection block={keyFacts} title={`${entry.name}: key facts at a glance`} />}

      {/* 4. Top things to do */}
      {pois.length > 0 && (
        <Section title={`What are the top things to do in ${entry.name}?`} id="things-to-do">
          <CardGrid>
            {pois.slice(0, 6).map((p) => (
              <li key={p.id}>
                <PoiCard poi={p} />
              </li>
            ))}
          </CardGrid>
          <p className="mt-4">
            <Link
              href={routes.thingsToDo(entry.slug)}
              className="inline-flex items-center gap-1 font-semibold text-lagoon-700 hover:underline"
            >
              All things to do in {entry.name} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </p>
        </Section>
      )}

      {/* 5. Best time to visit */}
      {bestTime && <BlockSection block={bestTime} title={`When is the best time to visit ${entry.name}?`} />}

      {/* 6. How to reach and get around */}
      {hasTravel && (
        <Section title={`How do I reach ${entry.name} and get around?`} id="how-to-reach">
          <div className="space-y-8">
            {reach && <BlockSection block={reach} level={3} />}
            {connections.length > 0 && (
              <Section title={`Ferry and road connections from ${entry.name}`} id="connections" level={3}>
                <TransferList routes={connections} names={names} />
              </Section>
            )}
            {around && <BlockSection block={around} level={3} />}
          </div>
        </Section>
      )}

      {/* 7. Where to stay */}
      {stay && <BlockSection block={stay} title={`Where should I stay in ${entry.name}?`} />}
      <HotelPrices place={entry.slug} placeName={entry.name} />

      {/* Further editorial content (tips, tables, long-form body) */}
      {page.body && <RichText doc={page.body} />}
      {otherBlocks(page.blocks, PLACED).map((b) => (
        <BlockSection key={b.id} block={b} />
      ))}

      {/* 8. Sample itineraries */}
      {itineraries.length > 0 && (
        <Section
          title={`Sample itineraries that include ${entry.name}`}
          id="itineraries"
          lead="Ready-made plans. Open one in the Itinerary Builder to change the dates, pace and stops."
        >
          <CardGrid>
            {itineraries.map((it) => (
              <li key={it.id} className="flex flex-col gap-2">
                <ItineraryCard itinerary={it} placeNames={placeNames(it.placeIds)} />
                <Link
                  href={`${routes.itineraryBuilder}?template=${it.slug}`}
                  className="inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold text-lagoon-700 hover:bg-lagoon-50"
                >
                  <Wand2 className="size-4" aria-hidden /> Customise this in the Itinerary Builder
                </Link>
              </li>
            ))}
          </CardGrid>
        </Section>
      )}

      {/* 9. Map */}
      <PlacesMap pois={pois} title={`Where are the things to do in ${entry.name}?`} />

      {/* 10. Traveller reviews */}
      <ReviewsSummary summary={rating} name={entry.name} target={{ type: "destination", id: entry.id }} />
      <TravellerPhotos target={{ type: "destination", id: entry.id }} name={entry.name} />
      <StoryTeasers placeId={entry.id} placeName={entry.name} />

      {/* 11. FAQs */}
      <FaqSection faqs={page.faqs} title={`${entry.name} FAQs`} />

      {/* 12. Author box */}
      <AuthorBox author={page.author} factChecker={page.factChecker} updatedAt={page.updatedAt} />

      {/* 13. Sources */}
      <SourcesList sources={allSources(page)} />

      {/* 14. Related places and guides (15, the sticky CTA, is in the sidebar) */}
      <RelatedLinks
        index={index}
        target={entry}
        types={["destination", "guide"]}
        title={`Places and guides related to ${entry.name}`}
      />

      <JsonLd
        data={touristDestinationJsonLd({
          name: entry.label,
          altNames: entry.label !== entry.name ? [entry.name, ...page.altNames] : page.altNames,
          description: page.quickAnswer ?? page.summary,
          path: entry.url,
          imageUrl: page.hero?.url,
          lat: entry.lat,
          lng: entry.lng,
          sameAs: page.sameAs,
          containedIn: region ? { name: region.name, path: region.url } : null,
          attractions: pois.filter((p) => p.kind === "attraction").map((p) => ({ name: p.name, path: p.url })),
        })}
      />
    </ContentLayout>
  );
}
