import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { MapPin, Users } from "lucide-react";
import { CardGrid, EntryCard } from "@/components/content/cards";
import { ContentLayout } from "@/components/content/content-layout";
import { RichText } from "@/components/content/rich-text";
import { Section } from "@/components/content/section";
import { TodoText } from "@/components/content/todo-text";
import { JsonLd } from "@/components/seo/json-ld";
import { richTextToPlain } from "@/lib/content/rich-text";
import { isShown, publicText } from "@/lib/content/todo";
import { getContentIndex } from "@/lib/data/content-index";
import type { IndexEntry } from "@/lib/data/index-types";
import { placeNamer, redirectOrNotFound } from "@/lib/data/lookup";
import { routeParams } from "@/lib/data/route-params";
import { getAuthorPage } from "@/lib/data/pages";
import { routes } from "@/lib/routes";
import { profilePageJsonLd } from "@/lib/seo/jsonld";
import { NOT_FOUND_METADATA, pageMetadata, pickDescription } from "@/lib/seo/metadata";

/**
 * Author / team profile (E-E-A-T): who writes and checks the content, their
 * credentials and the pages they are responsible for. ProfilePage data; a
 * team byline is marked up as an Organization, never as a person.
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

type Params = { author: string };

export async function generateStaticParams(): Promise<Params[]> {
  return routeParams.author();
}

async function load(params: Promise<Params>) {
  const { author } = await params;
  const index = await getContentIndex();
  const entry = index.authors.find((a) => a.slug === author);
  const path = routes.author(author);
  if (!entry) return { index, path, entry: null, page: null };
  return { index, path, entry, page: await getAuthorPage(entry.id) };
}

export async function generateMetadata({ params }: PageProps<"/team/[author]">): Promise<Metadata> {
  const { entry, page } = await load(params);
  if (!entry || !page) return NOT_FOUND_METADATA;
  return pageMetadata({
    title: page.isTeam ? `${page.name}: Who We Are` : `${page.name}, ${publicText(page.jobTitle) ?? "Author"}`,
    description: pickDescription(richTextToPlain(page.bio)),
    path: entry.url,
    modifiedAt: page.updatedAt,
  });
}

export default async function AuthorPage({ params }: PageProps<"/team/[author]">) {
  const { index, path, entry, page } = await load(params);
  if (!entry || !page) return redirectOrNotFound(path);

  const pick = <T extends IndexEntry>(list: T[], ids: string[]) => list.filter((e) => ids.includes(e.id));
  const pages: IndexEntry[] = [
    // Countries have no page of their own (they link to the destinations index).
    ...pick(
      index.destinations.filter((d) => d.kind !== "country"),
      page.bylines.destinations,
    ),
    ...pick(index.pois, page.bylines.pois),
    ...pick(index.guides, page.bylines.guides),
    ...pick(index.itineraries, page.bylines.itineraries),
  ];
  const credentials = page.credentials.filter(isShown);

  return (
    <ContentLayout
      crumbs={[{ name: page.name, href: entry.url }]}
      eyebrow={page.isTeam ? "Our team" : "Author"}
      title={page.name}
      meta={page.jobTitle && isShown(page.jobTitle) ? <TodoText value={page.jobTitle} /> : undefined}
    >
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
        {page.photo ? (
          <Image
            src={page.photo.url}
            alt={page.photo.alt}
            width={128}
            height={128}
            className="size-32 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span className="flex size-32 shrink-0 items-center justify-center rounded-full bg-lagoon-50 text-lagoon-700">
            <Users className="size-12" aria-hidden />
          </span>
        )}
        <div className="min-w-0 space-y-3">
          {page.location && isShown(page.location) && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="size-4" aria-hidden /> <TodoText value={page.location} />
            </p>
          )}
          {credentials.length > 0 && (
            <ul className="space-y-1 text-sm">
              {credentials.map((c, i) => (
                <li key={i}>
                  <TodoText value={c} />
                </li>
              ))}
            </ul>
          )}
          <RichText doc={page.bio} />
        </div>
      </div>

      <Section title="How we work" id="how-we-work">
        <p className="max-w-prose">
          Read our{" "}
          <Link href={routes.editorialPolicy} className="text-lagoon-700 underline underline-offset-2">
            editorial policy
          </Link>{" "}
          and{" "}
          <Link href={routes.howWeReview} className="text-lagoon-700 underline underline-offset-2">
            how we review places and moderate traveller reviews
          </Link>
          .
        </p>
      </Section>

      {pages.length > 0 && (
        <Section title={`Pages by ${page.name}`} id="pages">
          <CardGrid>
            {pages.map((e) => (
              <li key={`${e.type}:${e.id}`}>
                <EntryCard entry={e} placeNames={placeNamer(index)} />
              </li>
            ))}
          </CardGrid>
        </Section>
      )}

      <JsonLd
        data={profilePageJsonLd({
          name: page.name,
          slug: page.slug,
          isTeam: page.isTeam,
          jobTitle: page.jobTitle,
          photoUrl: page.photo?.url,
          sameAs: page.sameAs,
          description: richTextToPlain(page.bio).split("\n")[0],
          modifiedAt: page.updatedAt,
        })}
      />
    </ContentLayout>
  );
}
