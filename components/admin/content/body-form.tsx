"use client";

import { useId, useState } from "react";
import { RichEditor } from "@/components/editor/rich-editor";
import { saveBody } from "@/lib/admin/actions";
import type { ContentType } from "@/lib/admin/entities";
import type { RichDoc } from "@/lib/content/rich-text";
import { StatusLine, SubmitButton, useAdminAction } from "../form-bits";

/** The Body tab (or an author's bio): the page's main text in the rich text editor. */
export function BodyForm({ type, id, initial, label, hint }: { type: ContentType; id: string; initial: RichDoc | null; label: string; hint: string }) {
  const labelId = useId();
  const [doc, setDoc] = useState<unknown>(initial);
  const { pending, status, run } = useAdminAction();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveBody(type, id, doc), { success: "Saved." });
      }}
    >
      <div>
        <p id={labelId} className="text-sm font-medium">
          {label}
        </p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <RichEditor initial={initial} onChange={setDoc} labelId={labelId} headings={type === "author" ? [3] : [2, 3, 4]} code={type !== "author"} />
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending}>Save text</SubmitButton>
        <StatusLine status={status} />
      </div>
    </form>
  );
}
