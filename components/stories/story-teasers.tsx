import Link from "next/link";
import { PenLine } from "lucide-react";
import { Section } from "@/components/content/section";
import { routes } from "@/lib/routes";
import { getStoriesForPlace } from "@/lib/stories/data";
import { StoryCard } from "./story-card";

/**
 * "Real traveller stories from Havelock" on place, attraction and activity
 * pages (spec §9). Shown only when a published story visited the place, so
 * pages never carry an empty block.
 */
export async function StoryTeasers({ placeId, placeName }: { placeId: string; placeName: string }) {
  const stories = await getStoriesForPlace(placeId, 3);
  if (!stories.length) return null;
  return (
    <Section title={`Real traveller stories from ${placeName}`} id="traveller-stories">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stories.map((s) => (
          <li key={s.id}>
            <StoryCard story={s} />
          </li>
        ))}
      </ul>
      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Link href={routes.stories} className="font-semibold text-lagoon-700 hover:underline">
          All traveller stories
        </Link>
        <Link href={routes.writeStory()} rel="nofollow" className="inline-flex items-center gap-1 text-lagoon-700 hover:underline">
          <PenLine className="size-3.5" aria-hidden /> Share your own trip
        </Link>
      </p>
    </Section>
  );
}
