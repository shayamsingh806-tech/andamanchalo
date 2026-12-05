import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, MapPin, Route } from "lucide-react";
import { ContentLayout } from "@/components/content/content-layout";
import { RichText } from "@/components/content/rich-text";
import { Section } from "@/components/content/section";
import { ReportDialog } from "@/components/reviews/report-dialog";
import { JsonLd } from "@/components/seo/json-ld";
import { staticParams } from "@/lib/data/lookup";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { articleJsonLd } from "@/lib/seo/jsonld";
import { NOT_FOUND_METADATA, pageMetadata, pickDescription } from "@/lib/seo/metadata";
import { getStoryBySlug, getStorySlugs, getStoryTrip } from "@/lib/stories/data";

/**
 * A published traveller story: cover, body, gallery, places visited and the
 * author's itinerary when they keep it shared. Article structured data with
 * the traveller as author. Prerendered; moderation refreshes it.
 */

export const ensureStatic = "navigation";
// Everything depends on the URL (see app/(site)/guides/[slug]/page.tsx).
export const instant = false;

type Params = { slug: string };

export async function generateStaticParams(): Promise<Params[]> {
  const slugs = await getStorySlugs();
  return staticParams(
    slugs.map((s) => ({ slug: s.slug })),
    ["slug"],
  );
}

export async function generateMetadata({ params }: PageProps<"/stories/[slug]">): Promise<Metadata> {
  const story = await getStoryBySlug((await params).slug);
  if (!story) return NOT_FOUND_METADATA;
  return pageMetadata({
    title: story.title,
    seoTitle: story.seoTitle,
    description: pickDescription(story.seoDescription, story.excerpt),
    path: routes.story(story.slug),
    type: "article",
    publishedAt: story.publishedAt,
    modifiedAt: story.updatedAt,
  });
}

function tripDates(start: string | null, end: string | null): string | null {
  if (!start) return null;
  return end && end !== start ? `${formatDate(start)} to ${formatDate(end)}` : formatDate(start);
}

export default async function StoryPage({ params }: PageProps<"/stories/[slug]">) {
  const story = await getStoryBySlug((await params).slug);
  if (!story) notFound();
  const trip = story.hasTrip ? await getStoryTrip(story.id) : null;
  const path = routes.story(story.slug);
  const dates = tripDates(story.tripStart, story.tripEnd);
  const places = [...story.places, ...story.pois];

  return (
    <ContentLayout
      crumbs={[
        { name: "Traveller stories", href: routes.stories },
        { name: story.title, href: path },
      ]}
      eyebrow="Traveller story"
      title={story.title}
      meta={
        <>
          By{" "}
          {story.author ? (
            <Link href={routes.traveller(story.author.username)} className="font-semibold text-lagoon-700 hover:underline">
              {story.author.displayName}
            </Link>
          ) : (
            "a traveller"
          )}
          {story.publishedAt ? (
            <>
              {" "}
              · <time dateTime={story.publishedAt}>{formatDate(story.publishedAt)}</time>
            </>
          ) : null}
          {` · ${story.minutes} min read`}
        </>
      }
      hero={story.cover ? { ...story.cover, credit: story.author?.displayName ?? null, isStock: false } : null}
    >
      {(dates || places.length > 0 || trip) && (
        <dl className="grid gap-3 rounded-xl border p-5 text-sm sm:grid-cols-2">
          {dates ? (
            <div className="flex gap-2">
              <CalendarDays className="mt-0.5 size-4 shrink-0 text-lagoon-700" aria-hidden />
              <div>
                <dt className="font-semibold">When</dt>
                <dd>{dates}</dd>
              </div>
            </div>
          ) : null}
          {places.length ? (
            <div className="flex gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-lagoon-700" aria-hidden />
              <div>
                <dt className="font-semibold">Places visited</dt>
                <dd>
                  {places.map((p, i) => (
                    <span key={p.id}>
                      {i > 0 ? ", " : ""}
                      <Link href={p.url} className="text-lagoon-700 hover:underline">
                        {p.name}
                      </Link>
                    </span>
                  ))}
                </dd>
              </div>
            </div>
          ) : null}
          {trip ? (
            <div className="flex gap-2 sm:col-span-2">
              <Route className="mt-0.5 size-4 shrink-0 text-lagoon-700" aria-hidden />
              <div>
                <dt className="font-semibold">Their itinerary</dt>
                <dd>
                  <Link href={routes.sharedTrip(trip.shareId)} className="text-lagoon-700 hover:underline">
                    {trip.title}
                  </Link>
                  {trip.days ? ` (${trip.days} ${trip.days === 1 ? "day" : "days"})` : ""}
                </dd>
              </div>
            </div>
          ) : null}
        </dl>
      )}

      <RichText doc={story.body} ugc />

      {story.photos.length ? (
        <Section title="Photos from the trip" id="photos">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {story.photos.map((p) => (
              <li key={p.id}>
                <figure>
                  <Image
                    src={p.url}
                    alt={p.alt}
                    width={p.width ?? 800}
                    height={p.height ?? 600}
                    sizes="(min-width: 1024px) 20vw, (min-width: 640px) 33vw, 50vw"
                    placeholder={p.blurDataUrl ? "blur" : "empty"}
                    blurDataURL={p.blurDataUrl ?? undefined}
                    className="aspect-[4/3] w-full rounded-lg object-cover"
                  />
                  {p.caption ? <figcaption className="mt-1 text-xs text-muted-foreground">{p.caption}</figcaption> : null}
                </figure>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <aside className="space-y-3 rounded-xl border p-5 text-sm">
        {story.author ? (
          <p>
            Written by{" "}
            <Link href={routes.traveller(story.author.username)} className="font-semibold text-lagoon-700 hover:underline">
              {story.author.displayName}
            </Link>
            {story.authorBio ? <span className="text-muted-foreground"> · {story.authorBio}</span> : null}
          </p>
        ) : null}
        <p className="text-muted-foreground">
          This is a traveller&apos;s own account, read by our moderators before publishing. Prices, timings and ferry
          schedules change: check our guides for the latest details we&apos;ve verified.
          {story.editedAt ? ` Last edited ${formatDate(story.editedAt)}.` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Link href={routes.writeStory()} rel="nofollow" className="font-semibold text-lagoon-700 hover:underline">
            Share your own story
          </Link>
          <ReportDialog kind="story" id={story.id} />
        </div>
      </aside>

      <JsonLd
        data={articleJsonLd({
          headline: story.title,
          description: story.excerpt,
          path,
          imageUrl: story.cover?.url,
          publishedAt: story.publishedAt,
          modifiedAt: story.updatedAt,
          author: story.author && {
            name: story.author.displayName,
            slug: story.author.username,
            path: routes.traveller(story.author.username),
            isTeam: false,
          },
        })}
      />
    </ContentLayout>
  );
}
