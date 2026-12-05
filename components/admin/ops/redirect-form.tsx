"use client";

import { useId, useState } from "react";
import { deleteRedirect, saveRedirect } from "@/lib/admin/redirect-actions";
import { describedBy, FieldShell, inputClass, SmallButton, StatusLine, SubmitButton, useAdminAction } from "../form-bits";

export interface RedirectValue {
  id?: string;
  from_path: string;
  to_path: string;
  status_code: 301 | 302 | 308;
  match_prefix: boolean;
}

const EMPTY: RedirectValue = { from_path: "", to_path: "", status_code: 301, match_prefix: false };

/** Add a redirect, or edit one in place. */
export function RedirectForm({ initial, onDone }: { initial?: RedirectValue; onDone?: () => void }) {
  const uid = useId();
  const [v, setV] = useState<RedirectValue>(initial ?? EMPTY);
  const { pending, status, fields, run } = useAdminAction();
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveRedirect(v), {
          success: initial ? "Saved." : "Redirect added.",
          onOk: () => {
            if (!initial) setV(EMPTY);
            onDone?.();
          },
        });
      }}
    >
      <FieldShell id={`${uid}-from`} label="Old address" hint="e.g. /blog/havelock-guide" error={fields.from_path}>
        <input
          id={`${uid}-from`}
          className={inputClass}
          value={v.from_path}
          required
          onChange={(e) => setV({ ...v, from_path: e.target.value })}
          aria-describedby={describedBy(`${uid}-from`, "hint", fields.from_path)}
          aria-invalid={Boolean(fields.from_path)}
        />
      </FieldShell>
      <FieldShell id={`${uid}-to`} label="New address" hint="A path on this site, e.g. /destinations/…" error={fields.to_path}>
        <input
          id={`${uid}-to`}
          className={inputClass}
          value={v.to_path}
          required
          onChange={(e) => setV({ ...v, to_path: e.target.value })}
          aria-describedby={describedBy(`${uid}-to`, "hint", fields.to_path)}
          aria-invalid={Boolean(fields.to_path)}
        />
      </FieldShell>
      <FieldShell id={`${uid}-code`} label="Type">
        <select
          id={`${uid}-code`}
          className={inputClass}
          value={v.status_code}
          onChange={(e) => setV({ ...v, status_code: Number(e.target.value) as RedirectValue["status_code"] })}
        >
          <option value={301}>Permanent (301)</option>
          <option value={308}>Permanent (308)</option>
          <option value={302}>Temporary (302)</option>
        </select>
      </FieldShell>
      <label className="flex items-start gap-2 text-sm sm:col-span-3">
        <input type="checkbox" className="mt-1" checked={v.match_prefix} onChange={(e) => setV({ ...v, match_prefix: e.target.checked })} />
        <span>
          Also redirect everything under the old address
          <span className="block text-xs text-muted-foreground">/old/anything goes to /new/anything.</span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <SubmitButton pending={pending}>{initial ? "Save" : "Add redirect"}</SubmitButton>
        {onDone ? (
          <button type="button" onClick={onDone} className="text-sm font-medium text-muted-foreground hover:underline">
            Cancel
          </button>
        ) : null}
        <StatusLine status={status} />
      </div>
    </form>
  );
}

/** Edit and delete buttons for one row of the list. */
export function RedirectRowActions({ value }: { value: Required<Pick<RedirectValue, "id">> & RedirectValue }) {
  const [editing, setEditing] = useState(false);
  const { pending, status, run } = useAdminAction();
  if (editing) {
    return (
      <div className="min-w-[36rem] rounded-lg border bg-white p-3 text-left">
        <RedirectForm initial={value} onDone={() => setEditing(false)} />
      </div>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <SmallButton onClick={() => setEditing(true)} aria-label={`Edit the redirect from ${value.from_path}`}>
        Edit
      </SmallButton>
      <SmallButton
        className="text-destructive"
        disabled={pending}
        aria-label={`Delete the redirect from ${value.from_path}`}
        onClick={() => {
          if (window.confirm(`Delete the redirect from ${value.from_path}? Visitors to that address will see "page not found".`)) {
            run(() => deleteRedirect(value.id));
          }
        }}
      >
        Delete
      </SmallButton>
      <StatusLine status={status} className="sr-only" />
    </span>
  );
}
