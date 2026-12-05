import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BlocksEditor } from "@/components/admin/content/blocks-editor";
import { BodyForm } from "@/components/admin/content/body-form";
import { DetailsForm } from "@/components/admin/content/details-form";
import { FaqsEditor } from "@/components/admin/content/faqs-editor";
import { ItineraryItemsEditor } from "@/components/admin/content/itinerary-items-editor";
import { MediaPanel } from "@/components/admin/content/media-panel";
import { PublishPanel } from "@/components/admin/content/publish-panel";
import { SeoPanel } from "@/components/admin/content/seo-panel";
import { LoadingBlock } from "@/components/ui/loading";
import { editorClient, getAdminIndex, loadEditor, loadOptions } from "@/lib/admin/content";
import { CONTENT_TYPE_INFO, isContentType, STATUS_LABELS, TAB_LABELS, type EditorTab } from "@/lib/admin/entities";
import { detailFields, fieldKeys } from "@/lib/admin/fields";
import { schemaPreview } from "@/lib/admin/schema-preview";
import { generatedTitle } from "@/lib/admin/seo-check";
import type { AdminMedia, EditorData } from "@/lib/admin/types";
import { requireRole } from "@/lib/auth/session";
import { parseRichDoc } from "@/lib/content/rich-text";
import { siteUrl } from "@/lib/env";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";

/*
 * /admin/content/<type>/<id>?tab=…: one page's editor. Each tab is its own
 * form that saves on its own; the server re-renders after every save so the
 * checklist, badges and previews always reflect what is stored.
 */

export const metadata: Metadata = { title: "Edit page" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditPage({ params, searchParams }: PageProps<"/admin/content/[type]/[id]">) {
  return (
    <div className="max-w-6xl">
      <Suspense fallback={<LoadingBlock className="h-[32rem] w-full" />}>
        <Editor params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Editor({
  params,
  searchParams,
}: {
  params: Promise<{ type: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { type, id } = await params;
  if (!isContentType(type) || !UUID.test(id)) notFound();
  const { roles } = await requireRole(["editor"], routes.adminEdit(type, id));
  const info = CONTENT_TYPE_INFO[type];
  const sp = await searchParams;
  const tab: EditorTab = info.tabs.includes(sp.tab as EditorTab) ? (sp.tab as EditorTab) : "details";

  const supabase = await editorClient();
  const [data, options] = await Promise.all([loadEditor(supabase, type, id), loadOptions(supabase)]);
  if (!data) notFound();

  return (
    <div className="space-y-5">
      <div>
        <Link href={routes.adminContent(type)} className="text-sm text-lagoon-700 hover:underline">
          ← {info.plural}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{data.name}</h1>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">
            {type === "author" ? (data.status === "published" ? "Active" : "Inactive") : STATUS_LABELS[data.status]}
          </span>
          {data.path && data.status === "published" ? (
            <Link href={data.path} target="_blank" rel="noopener" className="text-sm font-medium text-lagoon-700 hover:underline">
              View live page<span className="sr-only"> (opens in a new tab)</span>
            </Link>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">{info.label}</p>
      </div>

      <nav aria-label="Editor sections" className="flex flex-wrap gap-1 border-b">
        {info.tabs.map((t) => (
          <Link
            key={t}
            href={routes.adminEdit(type, id, t === "details" ? undefined : t)}
            aria-current={t === tab ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-semibold",
              t === tab ? "border-lagoon-700 text-lagoon-700" : "border-transparent text-muted-foreground hover:text-ink",
            )}
          >
            {TAB_LABELS[t]}
            {t === "blocks" && data.blocks.length ? <span className="ml-1 text-xs font-normal">({data.blocks.length})</span> : null}
            {t === "faqs" && data.faqs.length ? <span className="ml-1 text-xs font-normal">({data.faqs.length})</span> : null}
          </Link>
        ))}
      </nav>

      <TabPanel tab={tab} data={data} options={options} isAdmin={roles.includes("admin")} supabase={supabase} />
    </div>
  );
}

async function TabPanel({
  tab,
  data,
  options,
  isAdmin,
  supabase,
}: {
  tab: EditorTab;
  data: EditorData;
  options: Awaited<ReturnType<typeof loadOptions>>;
  isAdmin: boolean;
  supabase: Awaited<ReturnType<typeof editorClient>>;
}) {
  const { type, id } = data;
  // Remount forms when the stored version changes, so they start from it.
  const key = `${id}-${data.updatedAt}`;
  switch (tab) {
    case "details": {
      const initial: Record<string, unknown> = Object.fromEntries(fieldKeys(detailFields(type)).map((k) => [k, data.row[k] ?? null]));
      initial.tag_ids = data.tagIds;
      initial.destination_ids = data.destinationIds;
      initial.sources = data.sources;
      return <DetailsForm key={key} type={type} id={id} initial={initial} options={options} />;
    }
    case "body":
      return type === "author" ? (
        <BodyForm key={key} type={type} id={id} initial={parseRichDoc(data.body)} label="Bio" hint="A few short paragraphs: who they are and how they know the islands." />
      ) : (
        <BodyForm
          key={key}
          type={type}
          id={id}
          initial={parseRichDoc(data.body)}
          label="Main text"
          hint="Use Heading 2 for sections. Link to other pages on this site where it helps the reader. Put facts that change (prices, timings) in fact blocks instead."
        />
      );
    case "blocks":
      return <BlocksEditor key={key} type={type} id={id} blocks={data.blocks} media={data.blockMedia} options={options} />;
    case "faqs":
      return <FaqsEditor key={key} type={type} id={id} faqs={data.faqs} />;
    case "items":
      return <ItineraryItemsEditor key={key} id={id} days={Number(data.row.days) || 1} items={data.items} options={options} />;
    case "media":
      return <MediaPanel key={key} type={type} id={id} hero={data.hero} used={usedImages(data)} />;
    case "seo": {
      const row = data.row;
      const str = (v: unknown) => (typeof v === "string" ? v : "");
      const used = usedImages(data);
      const schema = await schemaPreview(supabase, data, await getAdminIndex());
      return (
        <SeoPanel
          key={key}
          type={type}
          id={id}
          published={data.status === "published"}
          origin={siteUrl}
          path={data.path}
          schema={schema}
          initial={{
            slug: data.slug,
            seo_title: str(row.seo_title),
            seo_description: str(row.seo_description),
            canonical_path: str(row.canonical_path),
            noindex: row.noindex === true,
            og: data.og,
          }}
          check={{
            type,
            generatedTitle: generatedTitle(type, data.name, str(row.display_name) || null, data.updatedAt),
            summary: str(row.summary) || null,
            quickAnswer: str(row.quick_answer) || null,
            body: data.body,
            blocks: data.blocks.map((b) => ({
              type: b.type,
              data: b.data,
              heading: b.heading,
              verifiedAt: b.verifiedAt,
              needsVerification: b.needsVerification,
            })),
            faqs: data.faqs.map((f) => ({ question: f.question, answer: f.answer, verifiedAt: f.verifiedAt, needsVerification: f.needsVerification })),
            imageAlts: [...(data.hero ? [data.hero.alt] : []), ...used.filter((u) => u.where !== "Social image").map((u) => u.media.alt)],
            hasHero: Boolean(data.hero),
            hasAuthor: Boolean(row.author_id),
          }}
        />
      );
    }
    case "publish":
      return (
        <PublishPanel
          key={key}
          type={type}
          id={id}
          name={data.name}
          status={data.status}
          publishedAt={data.publishedAt}
          updatedAt={data.updatedAt}
          contentUpdatedAt={data.contentUpdatedAt}
          path={data.path}
          isAdmin={isAdmin}
        />
      );
  }
}

/** Images the page shows besides the hero: the social image and gallery blocks. */
function usedImages(data: EditorData): Array<{ media: AdminMedia; where: string }> {
  const out: Array<{ media: AdminMedia; where: string }> = [];
  if (data.og) out.push({ media: data.og, where: "Social image" });
  for (const b of data.blocks) {
    if (b.type !== "gallery") continue;
    const ids = (b.data as { mediaIds?: unknown })?.mediaIds;
    for (const mid of Array.isArray(ids) ? ids : []) {
      const m = typeof mid === "string" ? data.blockMedia[mid] : undefined;
      if (m) out.push({ media: m, where: b.heading ? `Gallery: ${b.heading}` : "Gallery" });
    }
  }
  return out;
}
