import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { StoryForm, type PlaceOption } from "@/components/stories/story-form";
import { LoadingBlock } from "@/components/ui/loading";
import { requireUser } from "@/lib/auth/session";
import { getContentIndex } from "@/lib/data/content-index";
import { routes } from "@/lib/routes";
import { getMyStory, getMyTripOptions } from "@/lib/stories/mine";
import { z } from "zod";

/*
 * /stories/write (new) and /stories/write?id=<story> (edit one of yours).
 * Login required; not indexed.
 */

export const metadata: Metadata = { title: "Share your Andaman story", robots: { index: false, follow: false } };

type Search = Record<string, string | string[] | undefined>;

export default function WriteStoryPage({ searchParams }: PageProps<"/stories/write">) {
  return (
    <div className="container-page max-w-3xl py-10">
      <Suspense fallback={<LoadingBlock className="h-[40rem] w-full" />}>
        <WriteStory searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function WriteStory({ searchParams }: { searchParams: Promise<Search> }) {
  const raw = (await searchParams).id;
  const id = raw === undefined ? null : z.uuid().safeParse(Array.isArray(raw) ? raw[0] : raw).data;
  if (id === undefined) notFound();
  const user = await requireUser(routes.writeStory(id ?? undefined));
  const [existing, trips, index] = await Promise.all([id ? getMyStory(id) : null, getMyTripOptions(), getContentIndex()]);
  if (id && !existing) notFound();

  // Islands, towns and areas (not the country or region pages) as "places visited".
  const destinations: PlaceOption[] = index.destinations
    .filter((d) => d.kind !== "country" && d.kind !== "region")
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map((d) => ({ id: d.id, name: d.name }));
  const placeName = new Map(index.destinations.map((d) => [d.id, d.name]));
  const pois: PlaceOption[] = index.pois
    .map((p) => ({ id: p.id, name: p.name, where: placeName.get(p.destinationId) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <p className="text-sm">
        <Link href={routes.stories} className="text-lagoon-700 hover:underline">
          Traveller stories
        </Link>
      </p>
      <h1 className="mt-1 text-3xl font-bold">{existing ? "Edit your story" : "Share your Andaman story"}</h1>
      {!existing ? (
        <p className="mt-2 text-muted-foreground">
          Tell other travellers how your trip really went. Published stories appear on our stories page and on the pages of
          the places you visited, with your name.
        </p>
      ) : null}
      {existing?.status === "removed" ? (
        <p className="mt-6 rounded-lg border p-4">
          This story was removed by our moderators, so it can&apos;t be edited.{" "}
          <Link href={routes.myStories} className="font-semibold text-lagoon-700 hover:underline">
            Back to My stories
          </Link>
        </p>
      ) : (
        <div className="mt-6">
          <StoryForm userId={user.id} existing={existing} destinations={destinations} pois={pois} trips={trips} />
        </div>
      )}
    </>
  );
}
