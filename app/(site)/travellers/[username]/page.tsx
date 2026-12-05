import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MapPin, UserRound } from "lucide-react";
import { ContentLayout } from "@/components/content/content-layout";
import { Section } from "@/components/content/section";
import { BadgeChip } from "@/components/reviews/badges";
import { ReviewFeed } from "@/components/reviews/review-feed";
import { StoryCard } from "@/components/stories/story-card";
import { JsonLd } from "@/components/seo/json-ld";
import { staticParams } from "@/lib/data/lookup";
import { formatDate } from "@/lib/format";
import { getTravellerProfile, PROFILE_INDEX_MIN_POSTS } from "@/lib/reviews/traveller";
import { BADGE_LABELS } from "@/lib/reviews/types";
import { routes } from "@/lib/routes";
import { profilePageJsonLd } from "@/lib/seo/jsonld";
import { NOT_FOUND_METADATA, pageMetadata } from "@/lib/seo/metadata";

/**
 * Public traveller profile (spec §9): badges, published reviews and stories.
 * ProfilePage structured data. Profiles with only a post or two are left
 * out of search results (noindex) until there's something worth finding.
 * Rendered on first visit, then cached; moderation decisions refresh it.
 */

export const ensureStatic = "navigation";
// Everything depends on the URL (see app/(site)/guides/[slug]/page.tsx).
export const instant = false;

type Params = { username: string };

export async function generateStaticParams(): Promise<Params[]> {
  // Profiles render on demand; the placeholder keeps the route prerenderable.
  return staticParams<Params>([], ["username"]);
}

export async function generateMetadata({ params }: PageProps<"/travellers/[username]">): Promise<Metadata> {
  const profile = await getTravellerProfile((await params).username);
  if (!profile) return NOT_FOUND_METADATA;
  const posts = profile.reviews.length + profile.stories.length;
  return pageMetadata({
    title: `${profile.displayName}: Andaman Reviews and Stories`,
    description: `${profile.displayName} has published ${profile.reviews.length} ${profile.reviews.length === 1 ? "review" : "reviews"} and ${profile.stories.length} ${profile.stories.length === 1 ? "story" : "stories"} about the Andaman Islands on Andaman Chalo.`,
    path: routes.traveller(profile.username),
    noindex: posts < PROFILE_INDEX_MIN_POSTS,
  });
}

export default async function TravellerPage({ params }: PageProps<"/travellers/[username]">) {
  const profile = await getTravellerProfile((await params).username);
  if (!profile) notFound();
  const path = routes.traveller(profile.username);
  const badges = profile.badges.filter((b) => BADGE_LABELS[b]);

  return (
    <ContentLayout
      crumbs={[{ name: profile.displayName, href: path }]}
      eyebrow="Traveller"
      title={profile.displayName}
      meta={
        <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>@{profile.username}</span>
          {profile.homeCity ? (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" aria-hidden /> {profile.homeCity}
            </span>
          ) : null}
          <span>Member since {formatDate(profile.memberSince)}</span>
        </span>
      }
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <span className="flex size-20 shrink-0 items-center justify-center rounded-full bg-lagoon-50 text-lagoon-700">
          <UserRound className="size-10" aria-hidden />
        </span>
        <div className="space-y-3">
          {badges.length ? (
            <ul className="flex flex-wrap gap-2" aria-label="Badges">
              {badges.map((b) => (
                <li key={b}>
                  <BadgeChip badge={b} showAll />
                </li>
              ))}
            </ul>
          ) : null}
          {profile.bio ? <p className="max-w-prose whitespace-pre-line">{profile.bio}</p> : null}
          <p className="text-sm text-muted-foreground">
            {profile.reviews.length} published {profile.reviews.length === 1 ? "review" : "reviews"} ·{" "}
            {profile.stories.length} published {profile.stories.length === 1 ? "story" : "stories"}
          </p>
        </div>
      </div>

      {profile.stories.length ? (
        <Section title={`Stories by ${profile.displayName}`} id="stories">
          <ul className="grid gap-4 sm:grid-cols-2">
            {profile.stories.map((s) => (
              <li key={s.id}>
                <StoryCard story={s} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {profile.reviews.length ? (
        <Section title={`Reviews by ${profile.displayName}`} id="reviews">
          <ReviewFeed items={profile.reviews} />
        </Section>
      ) : null}

      {!profile.reviews.length && !profile.stories.length ? (
        <p className="text-muted-foreground">{profile.displayName} hasn&apos;t published a review or story yet.</p>
      ) : null}

      <JsonLd
        data={profilePageJsonLd({
          name: profile.displayName,
          slug: profile.username,
          path,
          isTeam: false,
          description: profile.bio,
          modifiedAt: profile.updatedAt,
        })}
      />
    </ContentLayout>
  );
}
