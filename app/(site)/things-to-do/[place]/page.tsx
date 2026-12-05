import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CardGrid, PoiCard } from "@/components/content/cards";
import { ContentLayout } from "@/components/content/content-layout";
import { PlacesMap } from "@/components/content/places-map";
import { RelatedLinks } from "@/components/content/related-links";
import { Section } from "@/components/content/section";
import { StickyCta } from "@/components/content/sticky-cta";
import { TodoText } from "@/components/content/todo-text";
import { isShown } from "@/lib/content/todo";
import { getContentIndex } from "@/lib/data/content-index";
import { destinationCrumbs, findPlace, poisOf, redirectOrNotFound } from "@/lib/data/lookup";
import { routeParams } from "@/lib/data/route-params";
import { routes } from "@/lib/routes";
import { NOT_FOUND_METADATA, pageMetadata, pickDescription } from "@/lib/seo/metadata";

/**
 * Things to do in a place: every published attraction and activity there.
 * Built from the content index only (no extra queries). Places without any
 * published attraction or activity have no page (it would be thin).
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

type Params = { place: string };

export async function generateStaticParams(): Promise<Params[]> {
  return routeParams.thingsToDo();
}

async function load(params: Promise<Params>) {
  const { place } = await params;
  const index = await getContentIndex();
  const entry = findPlace(index, place);
  const pois = entry ? poisOf(index, entry.id) : [];
  return { index, path: routes.thingsToDo(place), entry: pois.length ? entry : undefined, pois };
}

const titleFor = (label: string) => `Things to Do in ${label}: Attractions & Activities`;

export async function generateMetadata({ params }: PageProps<"/things-to-do/[place]">): Promise<Metadata> {
  const { entry, pois } = await load(params);
  if (!entry) return NOT_FOUND_METADATA;
  const lastModified = pois.map((p) => p.lastModified).sort().at(-1);
  return pageMetadata({
    title: titleFor(entry.name),
    description: pickDescription(
      `Things to do in ${entry.name}: ${pois
        .slice(0, 5)
        .map((p) => p.name)
        .join(", ")} and more, with what to expect, tips and how to plan your day.`,
    ),
    path: routes.thingsToDo(entry.slug),
    noindex: entry.noindex,
    modifiedAt: lastModified,
  });
}

export default async function ThingsToDoPage({ params }: PageProps<"/things-to-do/[place]">) {
  const { index, path, entry, pois } = await load(params);
  if (!entry) return redirectOrNotFound(path);

  const attractions = pois.filter((p) => p.kind === "attraction");
  const activities = pois.filter((p) => p.kind === "activity");

  return (
    <ContentLayout
      crumbs={[...destinationCrumbs(index, entry), { name: "Things to do", href: path }]}
      eyebrow={entry.name}
      title={titleFor(entry.label)}
      meta={
        isShown(entry.summary) ? (
          <span className="block max-w-prose text-base">
            <TodoText value={entry.summary} />
          </span>
        ) : undefined
      }
      sidebar={<StickyCta context={entry.name} plannerQuery={`place=${entry.slug}`} />}
    >
      {attractions.length > 0 && (
        <Section title={`Which places should I see in ${entry.name}?`} id="attractions">
          <CardGrid>
            {attractions.map((p) => (
              <li key={p.id}>
                <PoiCard poi={p} />
              </li>
            ))}
          </CardGrid>
        </Section>
      )}

      {activities.length > 0 && (
        <Section title={`What activities can I do in ${entry.name}?`} id="activities">
          <CardGrid>
            {activities.map((p) => (
              <li key={p.id}>
                <PoiCard poi={p} />
              </li>
            ))}
          </CardGrid>
        </Section>
      )}

      <PlacesMap pois={pois} title={`Where are the things to do in ${entry.name}?`} />

      <p>
        <Link href={entry.url} className="inline-flex items-center gap-1 font-semibold text-lagoon-700 hover:underline">
          Read the full {entry.name} travel guide <ArrowRight className="size-4" aria-hidden />
        </Link>
      </p>

      <RelatedLinks index={index} target={entry} types={["destination", "guide"]} title="Plan the rest of your trip" />
    </ContentLayout>
  );
}
