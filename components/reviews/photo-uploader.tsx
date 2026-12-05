"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { ACCEPTED_PHOTO_TYPES } from "@/lib/media/compress";
import { uploadUgcPhoto } from "@/lib/media/upload";
import { cn } from "@/lib/utils";

/*
 * Photo picker for reviews and stories. Each photo is shrunk and re-encoded
 * in the browser (which removes EXIF data, GPS included) and uploaded to the
 * traveller's private folder straight away; the form then sends only the
 * paths. Photos stay private until a moderator approves the post.
 */

export type PhotoDraft =
  | { key: string; kind: "kept"; id: string; url: string; caption: string | null; published: boolean }
  | { key: string; kind: "new"; path: string; width: number; height: number; url: string; caption: string };

export function keptPhotos(photos: { id: string; url: string; caption: string | null; published: boolean }[]): PhotoDraft[] {
  return photos.map((p) => ({ key: p.id, kind: "kept", ...p }));
}

/** The photo fields of a review or story submission. */
export function photoPayload(photos: PhotoDraft[]) {
  return {
    keepPhotoIds: photos.flatMap((p) => (p.kind === "kept" ? [p.id] : [])),
    newPhotos: photos.flatMap((p) =>
      p.kind === "new" ? [{ path: p.path, caption: p.caption.trim() || undefined, width: p.width, height: p.height }] : [],
    ),
  };
}

export function PhotoUploader({
  userId,
  photos,
  setPhotos,
  max,
  label = "Photos",
  hint,
  onUploadingChange,
  captions = true,
}: {
  userId: string;
  photos: PhotoDraft[];
  setPhotos: Dispatch<SetStateAction<PhotoDraft[]>>;
  max: number;
  label?: string;
  hint?: string;
  onUploadingChange?: (uploading: number) => void;
  captions?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const room = max - photos.length - uploading;

  useEffect(() => onUploadingChange?.(uploading), [uploading, onUploadingChange]);
  const changeUploading = (delta: number) => setUploading((n) => n + delta);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const chosen = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > chosen.length) setError(`You can add up to ${max} photos.`);
    changeUploading(chosen.length);
    await Promise.all(
      chosen.map(async (file) => {
        try {
          const ref = await uploadUgcPhoto(file, userId);
          setPhotos((list) => [
            ...list,
            { key: ref.path, kind: "new", path: ref.path, width: ref.width, height: ref.height, url: ref.previewUrl, caption: "" },
          ]);
        } catch (e) {
          setError(e instanceof Error ? e.message : "A photo couldn't be uploaded.");
        } finally {
          changeUploading(-1);
        }
      }),
    );
    if (input.current) input.current.value = "";
  }

  return (
    <div>
      <p className="font-medium">
        {label} <span className="font-normal text-muted-foreground">(optional, up to {max})</span>
      </p>
      {hint ? <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p> : null}
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((p) => (
          <li key={p.key} className="overflow-hidden rounded-lg border bg-white">
            <div className="relative">
              {/* Signed or local preview URLs: next/image can't optimise these. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.caption || "Your photo"} className="aspect-[4/3] w-full object-cover" />
              <button
                type="button"
                onClick={() => setPhotos((list) => list.filter((x) => x.key !== p.key))}
                className="absolute top-1.5 right-1.5 rounded-full bg-ink/70 p-1 text-white hover:bg-ink"
                aria-label="Remove this photo"
              >
                <X className="size-4" aria-hidden />
              </button>
              {p.kind === "kept" && !p.published ? (
                <span className="absolute bottom-1.5 left-1.5 rounded bg-white/90 px-1.5 py-0.5 text-xs">Awaiting approval</span>
              ) : null}
            </div>
            {captions && p.kind === "new" ? (
              <label className="block p-2">
                <span className="sr-only">Caption</span>
                <input
                  value={p.caption}
                  maxLength={200}
                  onChange={(e) =>
                    setPhotos((list) => list.map((x) => (x.key === p.key && x.kind === "new" ? { ...x, caption: e.target.value } : x)))
                  }
                  placeholder="Caption (optional)"
                  className="w-full rounded border px-2 py-1 text-sm"
                />
              </label>
            ) : p.caption ? (
              <p className="line-clamp-2 p-2 text-xs text-muted-foreground">{p.caption}</p>
            ) : null}
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`up-${i}`} className="flex aspect-[4/3] items-center justify-center rounded-lg border border-dashed">
            <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
            <span className="sr-only">Uploading…</span>
          </li>
        ))}
        {room > 0 ? (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className={cn(
                "flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-sm text-lagoon-700 hover:bg-lagoon-50",
              )}
            >
              <ImagePlus className="size-6" aria-hidden />
              Add photos
            </button>
          </li>
        ) : null}
      </ul>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED_PHOTO_TYPES.join(",")}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => onFiles(e.target.files)}
      />
      <p className="mt-2 text-xs text-muted-foreground">
        Only photos you took yourself. We remove location data from every photo before it&apos;s stored.
      </p>
      {error ? (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
