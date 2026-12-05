"use client";

import { useId, useState } from "react";
import { addLeadNote, setLeadStatus } from "@/lib/admin/lead-actions";
import type { Enums } from "@/lib/supabase/database.types";
import { inputClass, StatusLine, SubmitButton, useAdminAction } from "../form-bits";

type LeadStatus = Enums<"lead_status">;

export function LeadStatusForm({ id, status, labels }: { id: string; status: LeadStatus; labels: Record<LeadStatus, string> }) {
  const uid = useId();
  const [value, setValue] = useState(status);
  const [note, setNote] = useState("");
  const { pending, status: line, run } = useAdminAction();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => setLeadStatus({ id, status: value, note: note || undefined }), { success: "Status updated.", onOk: () => setNote("") });
      }}
    >
      <div className="space-y-1">
        <label htmlFor={`${uid}-status`} className="text-sm font-medium">
          Status
        </label>
        <select id={`${uid}-status`} className={inputClass} value={value} onChange={(e) => setValue(e.target.value as LeadStatus)}>
          {Object.entries(labels).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${uid}-note`} className="text-sm font-medium">
          Note (optional)
        </label>
        <textarea id={`${uid}-note`} rows={2} className={inputClass} value={note} maxLength={4000} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending} disabled={value === status && !note}>
          Update
        </SubmitButton>
        <StatusLine status={line} />
      </div>
    </form>
  );
}

export function LeadNoteForm({ id }: { id: string }) {
  const uid = useId();
  const [kind, setKind] = useState<"note" | "email" | "whatsapp" | "call">("note");
  const [note, setNote] = useState("");
  const { pending, status, fields, run } = useAdminAction();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addLeadNote({ id, kind, note }), { success: "Added.", onOk: () => setNote("") });
      }}
    >
      <div className="flex flex-wrap gap-3">
        {(
          [
            ["note", "Note"],
            ["email", "Emailed"],
            ["whatsapp", "WhatsApp"],
            ["call", "Called"],
          ] as const
        ).map(([v, l]) => (
          <label key={v} className="flex items-center gap-1.5 text-sm">
            <input type="radio" name={`${uid}-kind`} value={v} checked={kind === v} onChange={() => setKind(v)} />
            {l}
          </label>
        ))}
      </div>
      <div className="space-y-1">
        <label htmlFor={`${uid}-text`} className="sr-only">
          Note
        </label>
        <textarea
          id={`${uid}-text`}
          rows={3}
          className={inputClass}
          value={note}
          required
          maxLength={4000}
          onChange={(e) => setNote(e.target.value)}
          aria-invalid={Boolean(fields.note)}
          placeholder="What happened, what's next"
        />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending} variant="secondary">
          Add to history
        </SubmitButton>
        <StatusLine status={status} />
      </div>
    </form>
  );
}
