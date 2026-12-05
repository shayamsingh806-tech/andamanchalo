"use client";

import { useState } from "react";
import { saveDetails } from "@/lib/admin/actions";
import type { ContentType } from "@/lib/admin/entities";
import { detailFields, pickFields } from "@/lib/admin/fields";
import type { EditorOptions } from "@/lib/admin/types";
import { FieldsEditor } from "../fields-editor";
import { StatusLine, SubmitButton, useAdminAction } from "../form-bits";

/** The Details tab: names, place in the tree, facts, bylines, interests and sources. */
export function DetailsForm({
  type,
  id,
  initial,
  options,
}: {
  type: ContentType;
  id: string;
  initial: Record<string, unknown>;
  options: EditorOptions;
}) {
  const fields = detailFields(type);
  const [value, setValue] = useState(initial);
  const { pending, status, fields: errors, run } = useAdminAction();

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveDetails(type, id, pickFields(fields, value)), { success: "Saved." });
      }}
    >
      <FieldsEditor fields={fields} value={value} onChange={setValue} ctx={{ options, media: {}, onMediaAdded: () => {}, errors }} />
      <div className="sticky bottom-0 flex items-center gap-3 border-t bg-white/95 py-3 backdrop-blur">
        <SubmitButton pending={pending}>Save details</SubmitButton>
        <StatusLine status={status} />
      </div>
    </form>
  );
}
