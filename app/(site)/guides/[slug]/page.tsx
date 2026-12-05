import type { Metadata } from "next";
import { AuthorBox } from "@/components/content/author-box";
import { BlockSection, KeyTakeaways } from "@/components/content/blocks";
import { ContentLayout } from "@/components/content/content-layout";
import { FaqSection } from "@/components/content/faq-section";
import { QuickAnswer } from "@/components/content/quick-answer";
import { RelatedLinks } from "@/components/content/related-links";
import { RichText } from "@/components/content/rich-text";
import { SourcesList } from "@/components/content/sources-list";
import { StickyCta } from "@/components/content/sticky-cta";
import { JsonLd } from "@/components/seo/json-ld";
import { findBlock, type BlockType } from "@/lib/content/blocks";
import { allSources, NEVER_SECTION, otherBlocks } from "@/lib/content/page-parts";
import { readingMinutes, richTextHeadings, richTextToPlain } from "@/lib/content/rich-text";
import { blockIsShown } from "@/lib/content/visible";
import { getContentIndex } from "@/lib/data/content-index";
import { redirectOrNotFound } from "@/lib/data/lookup";
import { routeParams } from "@/lib/data/route-params";
import { getGuidePage } from "@/lib/data/pages";
import { formatDate } from "@/lib/format";
import { routes } from "@/lib/routes";
import { articleJsonLd } from "@/lib/seo/jsonld";
import { NOT_FOUND_METADATA, pageMetadata, pickDescription } from "@/lib/seo/metadata";

/**
 * Long-form guide: key takeaways first (the direct answer), an on-page table
 * of contents from the body's question headings, then the body, FAQs, author
 * and sources. Article structured data.
 */

export const ensureStatic = "navigation";
/*
 * Every part of this page depends on the URL, so there is no shared App
 * Shell worth prefetching. Reading params inside <Suspense> would satisfy
 * instant-navigation validation, but React then ships the content in a hidden
 * streamed segment and visitors without JavaScript see only the fallback.
 * The page stays fully prerendered (ensureStatic), and notFound/redirect keep
 * real 404/308 status codes.
 */
export const instant = false;

type Params = { slug: string };

export async function generateStaticParams(): Promise<Params[]> {
  return routeParams.guide();
}

async function load(params: Promise<Params>) {
  const { slug } = await params;
  const index = await getContentIndex();
  const entry = index.guides.find((g) => g.slug === slug);
  const path = routes.guide(slug);
  if (!entry) return { index, path, entry: null, page: null };
  return { index, path, entry, page: await getGuidePage(entry.id) };
}

export async function generateMetadata({ params }: PageProps<"/guides/[slug]">): Promise<Metadata> {
  const { entry, page } = await load(params);
  if (!entry || !page) return NOT_FOUND_METADATA;
  return pageMetadata({
    title: page.title,
    seoTitle: page.seoTitle,
    description: pickDescription(page.seoDescription, page.quickAnswer, page.summary),
    path: entry.url,
    canonicalPath: page.canonicalPath,
    noindex: page.noindex,
    type: "article",
    publishedAt: page.publishedAt,
    modifiedAt: page.updatedAt,
  });
}

const PLACED: BlockType[] = [...NEVER_SECTION, "key_takeaways"];

export default async function GuidePage({ params }: PageProps<"/guides/[slug]">) {
  const { index, path, entry, page } = await load(params);
  if (!entry || !page) return redirectOrNotFound(path);

  const takeaways = findBlock(page.blocks, "key_takeaways");
  const headings = richTextHeadings(page.body);
  const minutes = page.readingMinutes ?? (page.body ? readingMinutes(richTextToPlain(page.body)) : null);
  const primary = index.destinations.find((d) => d.id === entry.primaryDestinationId);

  return (
    <ContentLayout
      crumbs={[
        { name: "Guides", href: routes.guides },
        { name: page.title, href: entry.url },
      ]}
      eyebrow="Guide"
      title={page.title}
      meta={
        <>
          {page.author && <>By {page.author.name} · </>}
          Updated <time dateTime={page.updatedAt}>{formatDate(page.updatedAt)}</time>
          {minutes && <> · {minutes} min read</>}
        </>
      }
      hero={page.hero}
      sidebar={<StickyCta context={primary?.name ?? "the Andamans"} plannerQuery={primary ? `place=${primary.slug}` : undefined} />}
    >
      {takeaways && blockIsShown(takeaways) && <KeyTakeaways data={takeaways.data} title={takeaways.heading ?? undefined} />}
      <QuickAnswer text={page.quickAnswer} />

      {headings.length > 1 && (
        <nav aria-label="On this page" className="rounded-xl border p-5">
          <p className="font-heading font-semibold">On this page</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
            {headings.map((h) => (
              <li key={h.id}>
                <a href={`#${h.id}`} className="text-lagoon-700 hover:underline">
                  {h.text}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {page.body && <RichText doc={page.body} />}
      {otherBlocks(page.blocks, PLACED).map((b) => (
        <BlockSection key={b.id} block={b} />
      ))}

      <FaqSection faqs={page.faqs} />
      <AuthorBox author={page.author} factChecker={page.factChecker} updatedAt={page.updatedAt} />
      <SourcesList sources={allSources(page)} />
      <RelatedLinks
        index={index}
        target={entry}
        types={["guide", "destination", "itinerary"]}
        title="Keep planning"
      />

      <JsonLd
        data={articleJsonLd({
          headline: page.title,
          description: page.quickAnswer ?? page.summary,
          path: entry.url,
          imageUrl: page.hero?.url,
          publishedAt: page.publishedAt,
          modifiedAt: page.updatedAt,
          author: page.author && {
            name: page.author.name,
            slug: page.author.slug,
            isTeam: page.author.isTeam,
            jobTitle: page.author.jobTitle,
            photoUrl: page.author.photo?.url,
            sameAs: page.author.sameAs,
          },
        })}
      />
    </ContentLayout>
  );
}
