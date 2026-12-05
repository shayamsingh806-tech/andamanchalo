"use client";

/* eslint-disable @next/next/no-img-element -- admin thumbnails of our own storage images; no optimisation needed */
import { useId, useState } from "react";
import { savePageMedia, updateMediaMeta } from "@/lib/admin/actions";
import type { ContentType } from "@/lib/admin/entities";
import type { AdminMedia } from "@/lib/admin/types";
import { FieldShell, inputClass, SmallButton, StatusLine, SubmitButton, useAdminAction } from "../form-bits";
import { MediaPicker } from "../media/media-picker";

/*
 * The Images tab: the page's hero image (an author's photo), and the alt
 * text and credits of every image the page shows. Gallery images are picked
 * in their gallery block; the social image in the SEO tab.
 */
export function MediaPanel({
  type,
  id,
  hero,
  used,
}: {
  type: ContentType;
  id: string;
  hero: AdminMedia | null;
  /** Other images on the page, with where they appear. */
  used: Array<{ media: AdminMedia; where: string }>;
}) {
  const [picking, setPicking] = useState(false);
  const { pending, status, run } = useAdminAction();
  const label = type === "author" ? "Photo" : "Hero image";
  const setHero = (m: AdminMedia | null) =>
    run(() => savePageMedia(type, id, { hero_media_id: m?.id ?? null }), { success: m ? `${label} updated.` : `${label} removed.` });

  // Each image once, hero first.
  const all = new Map<string, { media: AdminMedia; where: string[] }>();
  if (hero) all.set(hero.id, { media: hero, where: [label] });
  for (const u of used) {
    const e = all.get(u.media.id);
    if (e) e.where.push(u.where);
    else all.set(u.media.id, { media: u.media, where: [u.where] });
  }

  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{label}</h2>
        <p className="text-sm text-muted-foreground">
          {type === "author"
            ? "A clear portrait. Team bylines can use the logo or a team photo."
            : "Shown at the top of the page, in lists and behind the share card. Landscape, at least 1600 px wide, of this exact place."}
        </p>
        {hero ? (
          <img src={hero.url} alt={hero.alt} className="aspect-video w-full max-w-md rounded-lg border object-cover" />
        ) : (
          <p className="rounded-lg border border-dashed bg-white p-6 text-sm text-muted-foreground">No image yet.</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => setPicking(true)}
            className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50"
          >
            {hero ? "Change image" : "Choose an image"}
          </button>
          {hero ? (
            <SmallButton
              disabled={pending}
              className="text-destructive"
              onClick={() => {
                if (window.confirm(`Remove the ${label.toLowerCase()} from this page? The image stays in the library.`)) setHero(null);
              }}
            >
              Remove
            </SmallButton>
          ) : null}
        </div>
        <StatusLine status={status} />
        <MediaPicker
          open={picking}
          onOpenChange={setPicking}
          title={`Choose the ${label.toLowerCase()}`}
          onPick={(m) => {
            setPicking(false);
            setHero(m);
          }}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Alt text and credits</h2>
        <p className="text-sm text-muted-foreground">
          Describe what the image shows for people who can&apos;t see it. Changes apply everywhere the image is used.
        </p>
        {all.size === 0 ? <p className="text-sm text-muted-foreground">This page shows no images yet.</p> : null}
        <ul className="space-y-4">
          {[...all.values()].map(({ media, where }) => (
            <li key={media.id}>
              <MediaMetaForm media={media} where={where} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function MediaMetaForm({ media, where }: { media: AdminMedia; where: string[] }) {
  const uid = useId();
  const [v, setV] = useState({
    alt_text: media.alt,
    caption: media.caption ?? "",
    credit: media.credit ?? "",
    credit_url: media.creditUrl ?? "",
    license: media.license ?? "",
    is_stock: media.isStock,
  });
  const { pending, status, fields, run } = useAdminAction();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setV((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  return (
    <form
      className="grid gap-4 rounded-xl border bg-white p-3 sm:grid-cols-[160px_1fr]"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => updateMediaMeta({ id: media.id, ...v }), { success: "Saved." });
      }}
    >
      <div className="space-y-1">
        <img src={media.url} alt="" className="aspect-[4/3] w-full rounded-md object-cover" />
        <p className="text-xs text-muted-foreground">{where.join(", ")}</p>
      </div>
      <div className="space-y-3">
        <FieldShell id={`${uid}-alt`} label="Alt text" error={fields.alt_text} count={{ used: v.alt_text.length, max: 250 }}>
          <input id={`${uid}-alt`} className={inputClass} value={v.alt_text} onChange={set("alt_text")} required minLength={5} />
        </FieldShell>
        <FieldShell id={`${uid}-caption`} label="Caption (optional)" error={fields.caption}>
          <input id={`${uid}-caption`} className={inputClass} value={v.caption} onChange={set("caption")} maxLength={500} />
        </FieldShell>
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldShell id={`${uid}-credit`} label="Credit" error={fields.credit}>
            <input id={`${uid}-credit`} className={inputClass} value={v.credit} onChange={set("credit")} maxLength={200} />
          </FieldShell>
          <FieldShell id={`${uid}-credit-url`} label="Credit link (https)" error={fields.credit_url}>
            <input id={`${uid}-credit-url`} type="url" className={inputClass} value={v.credit_url} onChange={set("credit_url")} />
          </FieldShell>
          <FieldShell id={`${uid}-license`} label="Licence" error={fields.license}>
            <input id={`${uid}-license`} className={inputClass} value={v.license} onChange={set("license")} maxLength={120} />
          </FieldShell>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" checked={v.is_stock} onChange={set("is_stock")} />
            Stock photo
          </label>
        </div>
        <div className="flex items-center gap-3">
          <SubmitButton pending={pending} variant="secondary">
            Save image details
          </SubmitButton>
          <StatusLine status={status} />
        </div>
      </div>
    </form>
  );
}
