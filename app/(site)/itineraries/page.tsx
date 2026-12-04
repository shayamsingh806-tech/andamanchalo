import type { Metadata } from "next";
import Link from "next/link";
import { Wand2 } from "lucide-react";
import { CardGrid, ItineraryCard } from "@/components/content/cards";
import { ContentLayout } from "@/components/content/content-layout";
import { StickyCta } from "@/components/content/sticky-cta";
import { getContentIndex } from "@/lib/data/content-index";
import { placeNamer } from "@/lib/data/lookup";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";

/** Ready-made sample itineraries, shortest first. */

export const ensureStatic = "navigation";

export const metadata: Metadata = pageMetadata({
  title: "Andaman Itineraries: Day-by-Day Sample Trip Plans",
  description: "Day-by-day Andaman itineraries, including the ferry legs between islands. Open any plan in the Itinerary Builder to change the dates, pace and stops.",
  path: routes.itineraries,
});

export default async function ItinerariesPage() {
  const index = await getContentIndex();
  const itineraries = [...index.itineraries].sort((a, b) => a.days - b.days || a.title.localeCompare(b.title));
  const placeNames = placeNamer(index);

  return (
    <ContentLayout
      crumbs={[{ name: "Itineraries", href: routes.itineraries }]}
      eyebrow="Sample itineraries"
      title="Andaman itineraries"
      meta="Ready-made plans you can follow as they are or customise in the Itinerary Builder."
      sidebar={<StickyCta context="the Andamans" />}
    >
      {itineraries.length === 0 ? (
        <p className="text-muted-foreground">No itineraries have been published yet.</p>
      ) : (
        <CardGrid columns={2}>
          {itineraries.map((it) => (
            <li key={it.id} className="flex flex-col gap-2">
              <ItineraryCard itinerary={it} placeNames={placeNames(it.placeIds)} />
              <Link
                href={`${routes.itineraryBuilder}?template=${it.slug}`}
                className="inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold text-lagoon-700 hover:bg-lagoon-50"
              >
                <Wand2 className="size-4" aria-hidden /> Customise this in the Itinerary Builder
              </Link>
            </li>
          ))}
        </CardGrid>
      )}
    </ContentLayout>
  );
}
