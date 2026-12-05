import Link from "next/link";
import { ExternalLink, MapPin } from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import { findBlock, type BlockType } from "@/lib/content/blocks";
import { isShown, showTodos } from "@/lib/content/todo";
import { allSources, NEVER_SECTION, otherBlocks } from "@/lib/content/page-parts";
import type { ContentIndex, IndexDestination, IndexPoi } from "@/lib/data/index-types";
import { destinationCrumbs } from "@/lib/data/lookup";
import type { PoiPage, RatingSummary } from "@/lib/data/pages";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { touristAttractionJsonLd } from "@/lib/seo/jsonld";
import { AuthorBox } from "./author-box";
import { BlockSection } from "./blocks";
import { categoryLabel } from "./cards";
import { ContentLayout } from "./content-layout";
import { FaqSection } from "./faq-section";
import { QuickAnswer } from "./quick-answer";
import { RelatedLinks } from "./related-links";
import { StoryTeasers } from "@/components/stories/story-teasers";
import { getReviewsPage } from "@/lib/reviews/data";
import { DEFAULT_REVIEW_QUERY } from "@/lib/reviews/schema";
import { reviewsForJsonLd, ReviewsSummary } from "./reviews-summary";
import { TravellerPhotos } from "./traveller-photos";
import { RichText } from "./rich-text";
import { Section } from "./section";
import { SourcesList } from "./sources-list";
import { StickyCta } from "./sticky-cta";
import { TodoChip, TodoText } from "./todo-text";

/*
 * Attraction and activity pages: the lighter version of the place template
 * (spec §4): quick answer, key facts, what to expect, tips, reviews, FAQs,
 * map, nearby. Shared by /attractions/[slug] and /things-to-do/[place]/[activity].
 */

/** H1 and <title> for a POI. Activity names already include the place ("Scuba diving in Havelock"). */
export function poiHeadline(entry: IndexPoi): string {
  return entry.kind === "activity"
    ? `${entry.label}: What to Expect, Tips & FAQs`
    : `${entry.label}: Things to Know Before You Go`;
}

const PLACED: BlockType[] = [...NEVER_SECTION, "key_facts", "what_to_expect", "tips"];

export async function PoiArticle({
  index,
  entry,
  place,
  page,
  rating,
}: {
  index: ContentIndex;
  entry: IndexPoi;
  place: IndexDestination;
  page: PoiPage;
  rating: RatingSummary | null;
}) {
  const keyFacts = findBlock(page.blocks, "key_facts");
  const expect = findBlock(page.blocks, "what_to_expect");
  const tips = findBlock(page.blocks, "tips");
  const crumbs = [
    ...destinationCrumbs(index, place),
    { name: `Things to do in ${place.name}`, href: routes.thingsToDo(place.slug) },
    { name: entry.label, href: entry.url },
  ];
  const located = entry.lat != null && entry.lng != null;
  const question = entry.kind === "activity" ? `Is ${page.name} worth it?` : `Is ${page.name} worth visiting?`;
  const target = { type: "poi" as const, id: entry.id };
  // The same cached page the reviews block renders, for Review markup.
  const firstReviews = rating ? (await getReviewsPage(target, DEFAULT_REVIEW_QUERY)).reviews : [];

  return (
    <ContentLayout
      crumbs={crumbs}
      eyebrow={`${categoryLabel(entry.category)} · ${place.name}`}
      title={poiHeadline(entry)}
      meta={
        <>
          Updated <time dateTime={page.updatedAt}>{formatDate(page.updatedAt)}</time>
          {page.author && <> · By {page.author.name}</>}
        </>
      }
      hero={page.hero}
      sidebar={<StickyCta context={page.name} plannerQuery={`add=${entry.id}`} />}
    >
      <QuickAnswer text={page.quickAnswer} question={question} />
      {keyFacts && <BlockSection block={keyFacts} title={`${page.name}: key facts`} />}
      {expect && <BlockSection block={expect} />}
      {tips && <BlockSection block={tips} />}

      {page.body && <RichText doc={page.body} />}
      {otherBlocks(page.blocks, PLACED).map((b) => (
        <BlockSection key={b.id} block={b} />
      ))}

      <ReviewsSummary summary={rating} name={page.name} target={target} />
      <TravellerPhotos target={target} name={page.name} />
      <StoryTeasers placeId={place.id} placeName={place.name} />
      <FaqSection faqs={page.faqs} title={`${page.name} FAQs`} />

      <Section title={`Where is ${page.name}?`} id="map">
        <div className="flex items-start gap-3 rounded-xl border p-4 text-sm">
          <MapPin className="mt-0.5 size-5 shrink-0 text-coral" aria-hidden />
          <div className="space-y-1">
            <p>
              {page.area && isShown(page.area) && (
                <>
                  <TodoText value={page.area} />,{" "}
                </>
              )}
              <Link href={place.url} className="font-semibold text-ink hover:underline">
                {place.label}
              </Link>
            </p>
            {located ? (
              <p className="text-muted-foreground">
                {entry.lat!.toFixed(4)}, {entry.lng!.toFixed(4)} ·{" "}
                <a
                  href={`https://www.openstreetmap.org/?mlat=${entry.lat}&mlon=${entry.lng}#map=15/${entry.lat}/${entry.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-lagoon-700 underline underline-offset-2"
                >
                  Open map <ExternalLink className="size-3" aria-hidden />
                </a>
              </p>
            ) : (
              showTodos && <TodoChip note="verified coordinates for the map pin" />
            )}
          </div>
        </div>
      </Section>

      <RelatedLinks index={index} target={entry} types={["poi"]} title={`What else is near ${page.name}?`} />
      <AuthorBox author={page.author} factChecker={page.factChecker} updatedAt={page.updatedAt} />
      <SourcesList sources={allSources(page)} />
      <RelatedLinks
        index={index}
        target={entry}
        types={["guide", "itinerary"]}
        title="Related guides and itineraries"
        max={3}
        id="related-guides"
      />

      <JsonLd
        data={touristAttractionJsonLd({
          name: page.name,
          altNames: page.displayName && page.displayName !== page.name ? [page.displayName, ...page.altNames] : page.altNames,
          description: page.quickAnswer ?? page.summary,
          path: entry.url,
          imageUrl: page.hero?.url,
          lat: entry.lat,
          lng: entry.lng,
          sameAs: page.sameAs,
          containedIn: { name: place.name, path: place.url },
          rating,
          reviews: reviewsForJsonLd(firstReviews),
        })}
      />
    </ContentLayout>
  );
}
