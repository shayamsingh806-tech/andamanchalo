"use client";

/* eslint-disable @next/next/no-img-element -- admin thumbnails of our own storage images; no optimisation needed */
import { useEffect, useId, useState, useTransition } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { searchLibrary } from "@/lib/admin/actions";
import type { AdminMedia } from "@/lib/admin/types";
import { inputClass } from "../form-bits";
import { ImageUploader } from "./image-uploader";

/** Choose an image from the editorial library, or upload a new one. */
export function MediaPicker({
  open,
  onOpenChange,
  onPick,
  title = "Choose an image",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (media: AdminMedia) => void;
  title?: string;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<AdminMedia[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const search = (text: string) =>
    start(async () => {
      const res = await searchLibrary(text);
      if (res.ok) {
        setItems(res.media);
        setError(null);
      } else setError(res.message);
    });

  useEffect(() => {
    if (open && items === null) search("");
    // Load the library once, the first time the picker opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Pick an image from the library or upload a new one.</DialogDescription>
        </DialogHeader>
        <form
          role="search"
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            // The dialog renders in a portal, but React still bubbles events to the parent form.
            e.stopPropagation();
            search(q);
          }}
        >
          <label htmlFor={`${id}-q`} className="sr-only">
            Search by alt text
          </label>
          <input id={`${id}-q`} className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by alt text" />
          <button type="submit" className="rounded-lg border bg-white px-3 text-sm font-medium hover:bg-muted">
            Search
          </button>
        </form>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {pending && !items ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
        {items && items.length === 0 ? <p className="text-sm text-muted-foreground">No images yet. Upload one below.</p> : null}
        {items?.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {items.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onPick(m)}
                  className="block w-full overflow-hidden rounded-lg border text-left hover:border-lagoon focus-visible:outline-2 focus-visible:outline-lagoon"
                >
                  <img src={m.url} alt="" className="aspect-[4/3] w-full object-cover" loading="lazy" />
                  <span className="line-clamp-2 block p-1.5 text-xs">{m.alt}</span>
                  {m.isStock ? <span className="block px-1.5 pb-1.5 text-[11px] font-semibold text-amber-700">Stock</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <details>
          <summary className="cursor-pointer text-sm font-semibold">Upload a new image</summary>
          <div className="mt-3">
            <ImageUploader
              onUploaded={(m) => {
                setItems((list) => [m, ...(list ?? [])]);
                onPick(m);
              }}
            />
          </div>
        </details>
      </DialogContent>
    </Dialog>
  );
}
