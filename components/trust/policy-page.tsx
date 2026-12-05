import type { ReactNode } from "react";
import { ContentLayout } from "@/components/content/content-layout";
import { TodoText } from "@/components/content/todo-text";
import type { Crumb } from "@/components/content/breadcrumbs";
import { formatDate } from "@/lib/format";

/*
 * Frame for the trust and legal pages: one H1, the "last updated" date,
 * numbered sections with stable anchors and an "On this page" list. In
 * development a page that still needs review shows a TODO-VERIFY chip under
 * the date; production builds refuse to run while it is there
 * (scripts/predeploy.mts).
 */

export interface PolicySection {
  id: string;
  title: string;
  body: ReactNode;
}

export function PolicyPage({
  crumbs,
  eyebrow,
  title,
  updated,
  review,
  intro,
  sections,
  after,
}: {
  crumbs: Crumb[];
  eyebrow: string;
  title: string;
  /** ISO date the text last changed. */
  updated: string;
  /** "TODO-VERIFY: …" while the page still needs review; null once reviewed. */
  review: string | null;
  intro: ReactNode;
  sections: PolicySection[];
  /** Anything after the sections (forms, lists from the database). */
  after?: ReactNode;
}) {
  return (
    <ContentLayout
      crumbs={crumbs}
      eyebrow={eyebrow}
      title={title}
      meta={
        <>
          Last updated <time dateTime={updated}>{formatDate(updated)}</time>
          {review ? (
            <span className="ml-2">
              <TodoText value={review} />
            </span>
          ) : null}
        </>
      }
      sidebar={
        sections.length > 2 ? (
          <nav aria-labelledby="on-this-page" className="rounded-xl border p-4 text-sm lg:sticky lg:top-24">
            <h2 id="on-this-page" className="font-semibold">
              On this page
            </h2>
            <ol className="mt-2 space-y-1.5">
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="text-muted-foreground hover:text-ink hover:underline">
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        ) : undefined
      }
    >
      <div className="prose-content">{intro}</div>
      {sections.map((s) => (
        <section key={s.id} aria-labelledby={s.id} className="scroll-mt-24">
          <h2 id={s.id} className="text-2xl font-bold">
            {s.title}
          </h2>
          <div className="prose-content mt-3">{s.body}</div>
        </section>
      ))}
      {after}
    </ContentLayout>
  );
}

/** A business fact inside running text: the value, or a TODO-VERIFY chip in development. */
export function Fact({ value }: { value: string }) {
  return <TodoText value={value} />;
}
