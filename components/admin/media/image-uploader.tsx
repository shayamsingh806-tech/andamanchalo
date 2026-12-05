"use client";

import { useId, useRef, useState } from "react";
import { registerMedia } from "@/lib/admin/actions";
import type { AdminMedia } from "@/lib/admin/types";
import { preparePhoto } from "@/lib/media/compress";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { describedBy, FieldShell, inputClass, StatusLine, type Status } from "../form-bits";

/*
 * Upload an editorial image: the browser scales it down and re-encodes it
 * (which drops EXIF and GPS data), uploads it to the public media bucket
 * (editors only, by storage policy), then the server records it with its
 * alt text and credit and makes a blur placeholder.
 */

const ACCEPT = "image/jpeg,image/png,image/webp";

function randomName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function ImageUploader({ onUploaded }: { onUploaded: (media: AdminMedia) => void }) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [caption, setCaption] = useState("");
  const [credit, setCredit] = useState("");
  const [creditUrl, setCreditUrl] = useState("");
  const [license, setLicense] = useState("");
  const [isStock, setIsStock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!file) return setStatus({ kind: "error", text: "Choose an image first." });
    if (alt.trim().length < 5) return setFields({ alt_text: "Describe the image (at least 5 characters)." });
    const supabase = getBrowserSupabase();
    if (!supabase) return setStatus({ kind: "error", text: "Uploads aren't available right now." });
    setBusy(true);
    setStatus({ kind: "ok", text: "Preparing image…" });
    setFields({});
    try {
      const photo = await preparePhoto(file);
      const path = `editorial/${new Date().getUTCFullYear()}/${randomName()}.${photo.extension}`;
      setStatus({ kind: "ok", text: "Uploading…" });
      const { error } = await supabase.storage.from("media-public").upload(path, photo.blob, {
        contentType: photo.extension === "webp" ? "image/webp" : "image/jpeg",
        upsert: false,
      });
      if (error) throw new Error("The image couldn't be uploaded. Please try again.");
      const res = await registerMedia({
        path,
        width: photo.width,
        height: photo.height,
        alt_text: alt,
        caption,
        credit,
        credit_url: creditUrl,
        license,
        is_stock: isStock,
      });
      if (!res.ok) {
        await supabase.storage.from("media-public").remove([path]);
        setFields(res.fields ?? {});
        setStatus({ kind: "error", text: res.message });
        return;
      }
      setStatus({ kind: "ok", text: "Uploaded." });
      setFile(null);
      setAlt("");
      setCaption("");
      setCredit("");
      setCreditUrl("");
      setLicense("");
      setIsStock(false);
      if (fileRef.current) fileRef.current.value = "";
      onUploaded(res.media);
    } catch (error) {
      setStatus({ kind: "error", text: error instanceof Error ? error.message : "The image couldn't be uploaded." });
    } finally {
      setBusy(false);
    }
  }

  const f = (name: string) => `${id}-${name}`;
  return (
    <form onSubmit={upload} className="space-y-3 rounded-lg border bg-muted/30 p-3" aria-label="Upload a new image">
      <FieldShell id={f("file")} label="Image file" hint="JPEG, PNG or WebP. It is resized to 2048 px and location data is removed.">
        <input
          ref={fileRef}
          id={f("file")}
          type="file"
          accept={ACCEPT}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="block w-full text-sm"
        />
      </FieldShell>
      <FieldShell id={f("alt")} label="Alt text" hint="What the image shows, for people who can't see it." error={fields.alt_text} count={{ used: alt.length, max: 250 }}>
        <input
          id={f("alt")}
          className={inputClass}
          value={alt}
          onChange={(e) => setAlt(e.target.value)}
          maxLength={250}
          required
          aria-invalid={Boolean(fields.alt_text)}
          aria-describedby={describedBy(f("alt"), "hint", fields.alt_text)}
        />
      </FieldShell>
      <FieldShell id={f("caption")} label="Caption (optional)">
        <input id={f("caption")} className={inputClass} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={500} />
      </FieldShell>
      <div className="grid gap-3 sm:grid-cols-3">
        <FieldShell id={f("credit")} label="Credit">
          <input id={f("credit")} className={inputClass} value={credit} onChange={(e) => setCredit(e.target.value)} maxLength={200} />
        </FieldShell>
        <FieldShell id={f("credit-url")} label="Credit link" error={fields.credit_url}>
          <input id={f("credit-url")} className={inputClass} value={creditUrl} onChange={(e) => setCreditUrl(e.target.value)} placeholder="https://" />
        </FieldShell>
        <FieldShell id={f("license")} label="Licence">
          <input id={f("license")} className={inputClass} value={license} onChange={(e) => setLicense(e.target.value)} maxLength={120} />
        </FieldShell>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isStock} onChange={(e) => setIsStock(e.target.checked)} />
        Stock photo (our own photos are preferred)
      </label>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className="rounded-lg bg-lagoon-700 px-4 py-2 text-sm font-semibold text-white hover:bg-lagoon disabled:opacity-50">
          {busy ? "Uploading…" : "Upload image"}
        </button>
        <StatusLine status={status} />
      </div>
    </form>
  );
}
