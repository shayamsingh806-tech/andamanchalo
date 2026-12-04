import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CardGrid, PlaceCard } from "@/components/content/cards";
import { ContentLayout } from "@/components/content/content-layout";
import { Section } from "@/components/content/section";
import { StickyCta } from "@/components/content/sticky-cta";
import { TodoText } from "@/components/content/todo-text";
import { getContentIndex } from "@/lib/data/content-index";
import { childrenOf } from "@/lib/data/lookup";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";

/** All destinations: country > region > place, from the content index. */

export const ensureStatic = "navigation";

export const metadata: Metadata = pageMetadata({
  title: "Destinations: Islands and Places to Visit",
  description: "Every destination we cover, from the Andaman and Nicobar Islands down to each island, with things to do, best time to visit and how to get there.",
  path: routes.destinations,
});

export default async function DestinationsPage() {
  const index = await getContentIndex();
  const countries = index.destinations
    .filter((d) => d.kind === "country")
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  return (
    <ContentLayout
      crumbs={[{ name: "Destinations", href: routes.destinations }]}
      title="Destinations"
      meta="Choose a region or an island to see things to do, the best time to visit and how to get there."
      sidebar={<StickyCta context="the islands" />}
    >
      {countries.length === 0 && <p className="text-muted-foreground">No destinations have been published yet.</p>}
      {countries.map((country) => (
        <Section key={country.id} title={country.name} id={country.slug}>
          <div className="space-y-10">
            {childrenOf(index, country.id)
              .filter((r) => r.kind === "region")
              .map((region) => {
                const places = childrenOf(index, region.id).filter((p) => p.kind === "place");
                return (
                  <Section key={region.id} title={region.label} id={region.slug} level={3}>
                    {region.summary && (
                      <p className="max-w-prose text-muted-foreground">
                        <TodoText value={region.summary} />
                      </p>
                    )}
                    <p className="mt-2">
                      <Link href={region.url} className="inline-flex items-center gap-1 font-semibold text-lagoon-700 hover:underline">
                        {region.name} travel guide <ArrowRight className="size-4" aria-hidden />
                      </Link>
                    </p>
                    {places.length > 0 && (
                      <div className="mt-5">
                        <CardGrid>
                          {places.map((p) => (
                            <li key={p.id}>
                              <PlaceCard place={p} />
                            </li>
                          ))}
                        </CardGrid>
                      </div>
                    )}
                  </Section>
                );
              })}
          </div>
        </Section>
      ))}
    </ContentLayout>
  );
}
