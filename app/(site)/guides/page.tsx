import type { Metadata } from "next";
import { CardGrid, GuideCard } from "@/components/content/cards";
import { ContentLayout } from "@/components/content/content-layout";
import { Section } from "@/components/content/section";
import { StickyCta } from "@/components/content/sticky-cta";
import { getContentIndex } from "@/lib/data/content-index";
import { routes } from "@/lib/routes";
import { pageMetadata } from "@/lib/seo/metadata";

/** All long-form guides, grouped by category. */

export const ensureStatic = "navigation";

export const metadata: Metadata = pageMetadata({
  title: "Andaman Travel Guides: Best Time, Permits, Budget & More",
  description: "Planning guides for the Andaman Islands: when to go, how to get there, permits, budgets and more, researched and kept up to date by our editors.",
  path: routes.guides,
});

const CATEGORY_TITLE: Record<string, string> = {
  planning: "Trip planning",
};

export default async function GuidesPage() {
  const index = await getContentIndex();
  const byCategory = new Map<string, typeof index.guides>();
  for (const g of [...index.guides].sort((a, b) => a.title.localeCompare(b.title))) {
    byCategory.set(g.category, [...(byCategory.get(g.category) ?? []), g]);
  }

  return (
    <ContentLayout
      crumbs={[{ name: "Guides", href: routes.guides }]}
      eyebrow="Plan your trip"
      title="Andaman travel guides"
      meta="Straight answers to the questions travellers ask most, with sources and the date each fact was last checked."
      sidebar={<StickyCta context="the Andamans" />}
    >
      {index.guides.length === 0 && <p className="text-muted-foreground">No guides have been published yet.</p>}
      {[...byCategory].map(([category, guides]) => (
        <Section key={category} title={CATEGORY_TITLE[category] ?? category.replace(/[-_]/g, " ")} id={`category-${category}`}>
          <CardGrid>
            {guides.map((g) => (
              <li key={g.id}>
                <GuideCard guide={g} />
              </li>
            ))}
          </CardGrid>
        </Section>
      ))}
    </ContentLayout>
  );
}
