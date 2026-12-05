import Image from "next/image";
import Link from "next/link";
import { BookOpen, MapPin } from "lucide-react";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import type { StoryCardView } from "@/lib/stories/data";

/** A traveller story in lists: cover, title, author, places and reading time. */
export function StoryCard({ story, headingLevel = 3 }: { story: StoryCardView; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border bg-white transition-colors focus-within:border-lagoon hover:border-lagoon">
      {story.cover ? (
        <Image
          src={story.cover.url}
          alt={story.cover.alt}
          width={640}
          height={360}
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          placeholder={story.cover.blurDataUrl ? "blur" : "empty"}
          blurDataURL={story.cover.blurDataUrl ?? undefined}
          className="aspect-[16/9] w-full object-cover"
        />
      ) : (
        <div className="flex aspect-[16/9] items-center justify-center bg-gradient-to-br from-lagoon-50 to-sand" aria-hidden>
          <BookOpen className="size-8 text-lagoon-700/40" />
        </div>
      )}
      <div className="flex flex-1 flex-col p-4">
        <Heading className="font-heading text-lg font-semibold">
          <Link href={routes.story(story.slug)} className="after:absolute after:inset-0 hover:underline focus:outline-none">
            {story.title}
          </Link>
        </Heading>
        {story.excerpt ? <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{story.excerpt}</p> : null}
        <div className="mt-auto space-y-1 pt-3 text-xs text-muted-foreground">
          {story.places.length ? (
            <p className="flex items-center gap-1">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="line-clamp-1">{story.places.map((p) => p.name).join(", ")}</span>
            </p>
          ) : null}
          <p>
            {story.author ? `By ${story.author.displayName}` : "By a traveller"}
            {story.publishedAt ? ` · ${formatDate(story.publishedAt)}` : ""}
            {` · ${story.minutes} min read`}
          </p>
        </div>
      </div>
    </article>
  );
}
