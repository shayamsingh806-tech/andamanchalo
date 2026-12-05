import type { Metadata } from "next";
import Link from "next/link";
import { Wand2 } from "lucide-react";
import { AuthorBox } from "@/components/content/author-box";
import { BlockSection } from "@/components/content/blocks";
import { CardGrid, GuideCard, ItineraryCard, PlaceCard } from "@/components/content/cards";
import { ContentLayout } from "@/components/content/content-layout";
import { FaqSection } from "@/components/content/faq-section";
import { QuickAnswer } from "@/components/content/quick-answer";
import { RichText } from "@/components/content/rich-text";
import { Section } from "@/components/content/section";
import { SourcesList } from "@/components/content/sources-list";
import { StickyCta } from "@/components/content/sticky-cta";
import { JsonLd } from "@/components/seo/json-ld";
import { findBlock, type BlockType } from "@/lib/content/blocks";
import { allSources, NEVER_SECTION, otherBlocks } from "@/lib/content/page-parts";
import { getContentIndex } from "@/lib/data/content-index";
import {
  childrenOf,
  destinationCrumbs,
  findDestination,
  placeNamer,
  redirectOrNotFound,
} from "@/lib/data/lookup";
import { routeParams } from "@/lib/data/route-params";
import { getDestinationPage } from "@/lib/data/pages";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { touristDestinationJsonLd } from "@/lib/seo/jsonld";
import { contentYear, NOT_FOUND_METADATA, pageMetadata, pickDescription } from "@/lib/seo/metadata";

/*
 * Region page (e.g. the Andaman and Nicobar Islands): the hub that links to
 * every place in the region, its itineraries and its planning guides.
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

type Params = { country: string; region: string };

export async function generateStaticParams(): Promise<Params[]> {
  return routeParams.region();
}

async function load(params: Promise<Params>) {
  const { country, region } = await params;
  const index = await getContentIndex();
  const entry = findDestination(index, [country, region]);
  const path = routes.destination([country, region]);
  if (!entry || entry.kind !== "region") return { index, path, entry: null, page: null };
  return { index, path, entry, page: await getDestinationPage(entry.id) };
}

export async function generateMetadata({ params }: PageProps<"/destinations/[country]/[region]">): Promise<Metadata> {
  const { entry, page } = await load(params);
  if (!entry || !page) return NOT_FOUND_METADATA;
  return pageMetadata({
    title: `${entry.name} Travel Guide ${contentYear(page.updatedAt)}`,
    seoTitle: page.seoTitle,
    description: pickDescription(page.seoDescription, page.quickAnswer, page.summary),
    path: entry.url,
    canonicalPath: page.canonicalPath,
    noindex: page.noindex,
    modifiedAt: page.updatedAt,
  });
}

const PLACED: BlockType[] = [...NEVER_SECTION, "key_facts", "best_time", "how_to_reach", "getting_around", "where_to_stay"];

export default async function RegionPage({ params }: PageProps<"/destinations/[country]/[region]">) {
  const { index, path, entry, page } = await load(params);
  if (!entry || !page) return redirectOrNotFound(path);

  const places = childrenOf(index, entry.id).filter((d) => d.kind === "place");
  const inRegion = new Set([entry.id, ...places.map((p) => p.id)]);
  const itineraries = index.itineraries.filter((i) => i.regionId === entry.id).sort((a, b) => a.days - b.days);
  const guides = index.guides.filter((g) => g.destinationIds.some((id) => inRegion.has(id)));
  const placeNames = placeNamer(index);
  const block = <T extends BlockType>(type: T) => findBlock(page.blocks, type);
  const [keyFacts, bestTime, reach, around, stay] = [
    block("key_facts"),
    block("best_time"),
    block("how_to_reach"),
    block("getting_around"),
    block("where_to_stay"),
  ];

  return (
    <ContentLayout
      crumbs={destinationCrumbs(index, entry)}
      eyebrow="Destination guide"
      title={`${entry.label} Travel Guide ${contentYear(page.updatedAt)}: Places to Visit, Best Time & Tips`}
      meta={
        <>
          Updated <time dateTime={page.updatedAt}>{formatDate(page.updatedAt)}</time>
          {page.author && <> · By {page.author.name}</>}
        </>
      }
      hero={page.hero}
      sidebar={<StickyCta context={entry.name} />}
    >
      <QuickAnswer text={page.quickAnswer} question={`${entry.name}: is it worth visiting?`} />
      {keyFacts && <BlockSection block={keyFacts} title={`${entry.name}: key facts at a glance`} />}

      {places.length > 0 && (
        <Section title={`Which places should I visit in ${entry.name}?`} id="places">
          <CardGrid>
            {places.map((p) => (
              <li key={p.id}>
                <PlaceCard place={p} />
              </li>
            ))}
          </CardGrid>
        </Section>
      )}

      {bestTime && <BlockSection block={bestTime} title={`When is the best time to visit ${entry.name}?`} />}
      {reach && <BlockSection block={reach} />}
      {around && <BlockSection block={around} />}
      {stay && <BlockSection block={stay} />}

      {page.body && <RichText doc={page.body} />}
      {otherBlocks(page.blocks, PLACED).map((b) => (
        <BlockSection key={b.id} block={b} />
      ))}

      {itineraries.length > 0 && (
        <Section title={`Sample ${entry.name} itineraries`} id="itineraries">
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

      {guides.length > 0 && (
        <Section title={`Planning guides for ${entry.name}`} id="guides">
          <CardGrid>
            {guides.map((g) => (
              <li key={g.id}>
                <GuideCard guide={g} />
              </li>
            ))}
          </CardGrid>
        </Section>
      )}

      <FaqSection faqs={page.faqs} title={`${entry.name} FAQs`} />
      <AuthorBox author={page.author} factChecker={page.factChecker} updatedAt={page.updatedAt} />
      <SourcesList sources={allSources(page)} />

      <JsonLd
        data={touristDestinationJsonLd({
          name: entry.label,
          altNames: page.altNames,
          description: page.quickAnswer ?? page.summary,
          path: entry.url,
          imageUrl: page.hero?.url,
          lat: entry.lat,
          lng: entry.lng,
          sameAs: page.sameAs,
        })}
      />
    </ContentLayout>
  );
}
