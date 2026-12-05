import type { Metadata } from "next";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { ContentLayout } from "@/components/content/content-layout";
import { StoryCard } from "@/components/stories/story-card";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";
import { getPublishedStories } from "@/lib/stories/data";

/** /stories: published traveller stories, newest first. Prerendered; refreshed on each moderation decision. */

export const ensureStatic = "navigation";

export const metadata: Metadata = pageMetadata({
  title: "Andaman Travel Stories from Real Travellers",
  description:
    "First-hand Andaman trip stories from travellers: where they went, what surprised them and what they'd do differently. Every story is read by our moderators.",
  path: routes.stories,
});

export default async function StoriesPage() {
  const stories = await getPublishedStories(60);
  return (
    <ContentLayout
      crumbs={[{ name: "Traveller stories", href: routes.stories }]}
      eyebrow="From our travellers"
      title="Andaman travel stories"
      meta="Trips told by the people who took them. Our moderators read every story before it's published; the experiences and opinions are the travellers' own."
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed p-5">
        <p className="text-muted-foreground">Been to the Andamans? Your story helps the next traveller plan.</p>
        <Link
          href={routes.writeStory()}
          rel="nofollow"
          className="inline-flex items-center gap-2 rounded-full bg-lagoon px-4 py-2 text-sm font-semibold text-white hover:bg-lagoon-700"
        >
          <PenLine className="size-4" aria-hidden /> Share your story
        </Link>
      </div>
      {stories.length === 0 ? (
        <p className="text-muted-foreground">No stories have been published yet. Yours could be the first.</p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {stories.map((s) => (
            <li key={s.id}>
              <StoryCard story={s} headingLevel={2} />
            </li>
          ))}
        </ul>
      )}
    </ContentLayout>
  );
}
