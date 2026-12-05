"use client";

/* eslint-disable @next/next/no-img-element -- admin thumbnail of our own storage image */
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { useId, useState } from "react";
import { saveSeo } from "@/lib/admin/actions";
import type { ContentType } from "@/lib/admin/entities";
import { seoChecklist, serpDescription, serpTitle, type ChecklistInput, type CheckStatus } from "@/lib/admin/seo-check";
import type { AdminMedia } from "@/lib/admin/types";
import { cn } from "@/lib/utils";
import { describedBy, FieldShell, inputClass, SmallButton, StatusLine, SubmitButton, useAdminAction } from "../form-bits";
import { MediaPicker } from "../media/media-picker";

/*
 * The SEO tab (spec §11): slug, title, description, canonical, social image
 * and noindex, with a live search-result preview and checklist that update
 * as you type, and the structured data the page publishes.
 */

export interface SeoInitial {
  slug: string;
  seo_title: string;
  seo_description: string;
  canonical_path: string;
  noindex: boolean;
  og: AdminMedia | null;
}

const ICONS: Record<CheckStatus, { Icon: typeof CheckCircle2; className: string; label: string }> = {
  pass: { Icon: CheckCircle2, className: "text-lagoon-700", label: "Pass" },
  warn: { Icon: AlertTriangle, className: "text-amber-600", label: "Check" },
  fail: { Icon: XCircle, className: "text-destructive", label: "Fix" },
};

export function SeoPanel({
  type,
  id,
  initial,
  published,
  check,
  origin,
  path,
  schema,
}: {
  type: ContentType;
  id: string;
  initial: SeoInitial;
  published: boolean;
  /** Everything the checklist needs except the fields edited here. */
  check: Omit<ChecklistInput, "seoTitle" | "seoDescription" | "noindex" | "now">;
  /** https://example.com */
  origin: string;
  /** The page's current public path (null when it has no page of its own). */
  path: string | null;
  /** Pretty-printed JSON-LD from the last saved version. */
  schema: string | null;
}) {
  const uid = useId();
  const [v, setV] = useState(initial);
  const [picking, setPicking] = useState(false);
  const { pending, status, fields, run } = useAdminAction();

  const title = serpTitle(v.seo_title, check.generatedTitle);
  const description = serpDescription(v.seo_description, check.quickAnswer, check.summary);
  // The last path segment is the slug (countries live at /destinations).
  const livePath = path && path.endsWith(`/${initial.slug}`) ? `${path.slice(0, -initial.slug.length)}${v.slug}` : path;
  const items = seoChecklist({
    ...check,
    seoTitle: v.seo_title || null,
    seoDescription: v.seo_description || null,
    noindex: v.noindex,
    imageAlts: v.og ? [...check.imageAlts, v.og.alt] : check.imageAlts,
  });
  const host = origin.replace(/^https?:\/\//, "");
  const set = (k: "slug" | "seo_title" | "seo_description" | "canonical_path") => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV((x) => ({ ...x, [k]: e.target.value }));

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_380px]">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              saveSeo(type, id, {
                slug: v.slug,
                seo_title: v.seo_title,
                seo_description: v.seo_description,
                canonical_path: v.canonical_path,
                og_media_id: v.og?.id ?? null,
                noindex: v.noindex,
              }),
            { success: "Saved." },
          );
        }}
      >
        <section aria-labelledby={`${uid}-serp`} className="space-y-2">
          <h2 id={`${uid}-serp`} className="text-sm font-semibold">
            Search result preview
          </h2>
          <div className="rounded-xl border bg-white p-4" style={{ fontFamily: "Arial, sans-serif" }}>
            <p className="truncate text-xs text-[#202124]">
              {host}
              {livePath ? livePath.split("/").filter(Boolean).map((s) => ` › ${s}`) : null}
            </p>
            <p className="mt-1 truncate text-xl leading-snug text-[#1a0dab]">{title}</p>
            <p className="mt-1 line-clamp-2 text-sm text-[#4d5156]">
              {description ?? <span className="italic">No description: search engines will pick text from the page.</span>}
            </p>
          </div>
          {v.noindex ? <p className="text-sm font-medium text-amber-700">Hidden from search engines (noindex is on).</p> : null}
        </section>

        <FieldShell
          id={`${uid}-slug`}
          label="Address (slug)"
          hint={
            published
              ? "Changing the address of a published page redirects the old address to the new one automatically."
              : "Lowercase words joined by hyphens."
          }
          error={fields.slug}
        >
          <input
            id={`${uid}-slug`}
            className={inputClass}
            value={v.slug}
            onChange={set("slug")}
            required
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            aria-describedby={describedBy(`${uid}-slug`, "hint", fields.slug)}
            aria-invalid={Boolean(fields.slug)}
          />
        </FieldShell>
        <FieldShell
          id={`${uid}-title`}
          label="SEO title (optional)"
          hint={`Leave empty to use "${serpTitle(null, check.generatedTitle)}".`}
          error={fields.seo_title}
          count={{ used: v.seo_title.length, max: 60 }}
        >
          <input
            id={`${uid}-title`}
            className={inputClass}
            value={v.seo_title}
            onChange={set("seo_title")}
            aria-describedby={describedBy(`${uid}-title`, "hint", fields.seo_title)}
            aria-invalid={Boolean(fields.seo_title)}
          />
        </FieldShell>
        <FieldShell
          id={`${uid}-desc`}
          label="Meta description (optional)"
          hint="Leave empty to use the quick answer or summary."
          error={fields.seo_description}
          count={{ used: v.seo_description.length, max: 155 }}
        >
          <textarea
            id={`${uid}-desc`}
            rows={3}
            className={inputClass}
            value={v.seo_description}
            onChange={set("seo_description")}
            aria-describedby={describedBy(`${uid}-desc`, "hint", fields.seo_description)}
            aria-invalid={Boolean(fields.seo_description)}
          />
        </FieldShell>
        <FieldShell
          id={`${uid}-canonical`}
          label="Canonical path (optional)"
          hint="Only when another page on this site is the main version of this content, e.g. /guides/best-time-to-visit."
          error={fields.canonical_path}
        >
          <input
            id={`${uid}-canonical`}
            className={inputClass}
            value={v.canonical_path}
            onChange={set("canonical_path")}
            placeholder={livePath ?? ""}
            aria-describedby={describedBy(`${uid}-canonical`, "hint", fields.canonical_path)}
            aria-invalid={Boolean(fields.canonical_path)}
          />
        </FieldShell>

        <div className="space-y-2">
          <p className="text-sm font-medium">Social image (optional)</p>
          <p className="text-xs text-muted-foreground">Drawn behind the title on the share card. Leave empty to use the hero image.</p>
          {v.og ? <img src={v.og.url} alt={v.og.alt} className="aspect-[1200/630] w-full max-w-xs rounded-lg border object-cover" /> : null}
          <div className="flex gap-2">
            <SmallButton onClick={() => setPicking(true)}>{v.og ? "Change" : "Choose an image"}</SmallButton>
            {v.og ? (
              <SmallButton className="text-destructive" onClick={() => setV((x) => ({ ...x, og: null }))}>
                Remove
              </SmallButton>
            ) : null}
          </div>
          <MediaPicker
            open={picking}
            onOpenChange={setPicking}
            title="Choose the social image"
            onPick={(m) => {
              setPicking(false);
              setV((x) => ({ ...x, og: m }));
            }}
          />
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={v.noindex} onChange={(e) => setV((x) => ({ ...x, noindex: e.target.checked }))} />
          <span>
            <span className="font-medium">Hide from search engines (noindex)</span>
            <span className="block text-xs text-muted-foreground">The page stays visible to visitors but leaves the sitemap and search results.</span>
          </span>
        </label>

        <div className="sticky bottom-0 flex items-center gap-3 border-t bg-white/95 py-3 backdrop-blur">
          <SubmitButton pending={pending}>Save SEO settings</SubmitButton>
          <StatusLine status={status} />
        </div>
      </form>

      <aside className="space-y-6">
        <section aria-labelledby={`${uid}-check`} className="rounded-xl border bg-white p-4">
          <h2 id={`${uid}-check`} className="font-semibold">
            Checklist
          </h2>
          <p className="text-xs text-muted-foreground">Updates as you type; other tabs count once saved.</p>
          <ul className="mt-3 space-y-3">
            {items.map((item) => {
              const { Icon, className, label } = ICONS[item.status];
              return (
                <li key={item.id} className="flex gap-2 text-sm">
                  <Icon className={cn("mt-0.5 size-4 shrink-0", className)} aria-label={label} />
                  <span>
                    <span className="font-medium">{item.label}</span>
                    <span className="block text-xs text-muted-foreground">{item.detail}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby={`${uid}-schema`} className="rounded-xl border bg-white p-4">
          <h2 id={`${uid}-schema`} className="font-semibold">
            Structured data
          </h2>
          <p className="text-xs text-muted-foreground">
            From the last saved version. Breadcrumbs, ratings and reviews are added on the live page; FAQs with placeholders are left out.
          </p>
          {schema ? (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium">Show JSON-LD</summary>
              <pre className="mt-2 max-h-96 overflow-auto rounded-md bg-muted p-3 text-xs">{schema}</pre>
            </details>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Nothing yet: add a summary or quick answer (and stops, for itineraries).</p>
          )}
        </section>
      </aside>
    </div>
  );
}
