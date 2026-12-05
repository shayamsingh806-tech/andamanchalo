import type { Metadata } from "next";
import Link from "next/link";
import { Wand2 } from "lucide-react";
import { AuthorBox } from "@/components/content/author-box";
import { BlockSection } from "@/components/content/blocks";
import { ContentLayout } from "@/components/content/content-layout";
import { FaqSection } from "@/components/content/faq-section";
import { ItineraryDays } from "@/components/content/itinerary-days";
import { QuickAnswer } from "@/components/content/quick-answer";
import { RelatedLinks } from "@/components/content/related-links";
import { RichText } from "@/components/content/rich-text";
import { Section } from "@/components/content/section";
import { SourcesList } from "@/components/content/sources-list";
import { StickyCta } from "@/components/content/sticky-cta";
import { JsonLd } from "@/components/seo/json-ld";
import { findBlock, type BlockType } from "@/lib/content/blocks";
import { allSources, NEVER_SECTION, otherBlocks } from "@/lib/content/page-parts";
import { getContentIndex } from "@/lib/data/content-index";
import { placeNamer, redirectOrNotFound } from "@/lib/data/lookup";
import { routeParams } from "@/lib/data/route-params";
import { getItineraryPage } from "@/lib/data/pages";
import { formatDate, formatPriceRange } from "@/lib/format";
import { routes } from "@/lib/routes";
import { touristTripJsonLd } from "@/lib/seo/jsonld";
import { NOT_FOUND_METADATA, pageMetadata, pickDescription } from "@/lib/seo/metadata";

/**
 * A ready-made itinerary: day-by-day timeline with ferry legs, a one-click
 * "Customise this in the Itinerary Builder" and TouristTrip structured data.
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

type Params = { slug: string };

export async function generateStaticParams(): Promise<Params[]> {
  return routeParams.itinerary();
}

async function load(params: Promise<Params>) {
  const { slug } = await params;
  const index = await getContentIndex();
  const entry = index.itineraries.find((i) => i.slug === slug);
  const path = routes.itinerary(slug);
  if (!entry) return { index, path, entry: null, page: null };
  return { index, path, entry, page: await getItineraryPage(entry.id) };
}

export async function generateMetadata({ params }: PageProps<"/itineraries/[slug]">): Promise<Metadata> {
  const { entry, page } = await load(params);
  if (!entry || !page) return NOT_FOUND_METADATA;
  return pageMetadata({
    title: page.title,
    seoTitle: page.seoTitle,
    description: pickDescription(page.seoDescription, page.quickAnswer, page.summary),
    path: entry.url,
    canonicalPath: page.canonicalPath,
    noindex: page.noindex,
    modifiedAt: page.updatedAt,
  });
}

const TRAVELLER_LABEL: Record<string, string> = {
  solo: "Solo travellers",
  couple: "Couples",
  honeymoon: "Honeymooners",
  family: "Families",
  friends: "Friends",
  group: "Groups",
};

const PLACED: BlockType[] = [...NEVER_SECTION, "key_facts"];

export default async function ItineraryPage({ params }: PageProps<"/itineraries/[slug]">) {
  const { index, path, entry, page } = await load(params);
  if (!entry || !page) return redirectOrNotFound(path);

  const poisById = new Map(index.pois.map((p) => [p.id, p]));
  const names = new Map(index.destinations.map((d) => [d.id, d.name]));
  const places = placeNamer(index)(entry.placeIds);
  const keyFacts = findBlock(page.blocks, "key_facts");
  const cost = formatPriceRange(page.estCostMin, page.estCostMax);
  const builderHref = `${routes.itineraryBuilder}?template=${page.slug}`;
  // Ordered, unique stops for TouristTrip (published attractions/activities only).
  const stops = [...new Set(page.items.map((i) => i.poiId).filter((id): id is string => Boolean(id)))]
    .map((id) => poisById.get(id))
    .filter((p) => p !== undefined)
    .map((p) => ({ name: p.name, path: p.url }));

  return (
    <ContentLayout
      crumbs={[
        { name: "Itineraries", href: routes.itineraries },
        { name: page.title, href: entry.url },
      ]}
      eyebrow={`${page.days}-day itinerary`}
      title={page.title}
      meta={
        <>
          {places.length > 0 && <>{places.join(" · ")} · </>}
          Updated <time dateTime={page.updatedAt}>{formatDate(page.updatedAt)}</time>
        </>
      }
      hero={page.hero}
      sidebar={<StickyCta context={places.length === 1 ? places[0] : (names.get(entry.regionId) ?? "the islands")} plannerQuery={`template=${page.slug}`} />}
    >
      <QuickAnswer text={page.quickAnswer} />

      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={builderHref}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 font-semibold text-primary-foreground hover:bg-lagoon-700"
        >
          <Wand2 className="size-4" aria-hidden /> Customise this in the Itinerary Builder
        </Link>
        {page.travellerTypes.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Suits: {page.travellerTypes.map((t) => TRAVELLER_LABEL[t] ?? t).join(", ")}
          </p>
        )}
      </div>

      {keyFacts && <BlockSection block={keyFacts} title="This trip at a glance" />}
      {cost && (
        <p className="text-sm">
          Estimated cost: <strong>{cost}</strong>
        </p>
      )}

      <Section title="Day-by-day plan" id="day-by-day">
        <ItineraryDays items={page.items} days={page.days} pois={poisById} places={names} />
      </Section>

      {page.body && <RichText doc={page.body} />}
      {otherBlocks(page.blocks, PLACED).map((b) => (
        <BlockSection key={b.id} block={b} />
      ))}

      <FaqSection faqs={page.faqs} />
      <AuthorBox author={page.author} factChecker={page.factChecker} updatedAt={page.updatedAt} />
      <SourcesList sources={allSources(page)} />
      <RelatedLinks index={index} target={entry} types={["itinerary", "destination", "guide"]} title="Similar trips and guides" />

      <JsonLd
        data={touristTripJsonLd({
          name: page.title,
          description: page.quickAnswer ?? page.summary,
          path: entry.url,
          touristTypes: page.travellerTypes.map((t) => TRAVELLER_LABEL[t] ?? t),
          stops,
        })}
      />
    </ContentLayout>
  );
}
