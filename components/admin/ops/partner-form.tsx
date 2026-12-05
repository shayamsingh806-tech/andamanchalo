"use client";

/* eslint-disable @next/next/no-img-element -- admin thumbnails of our own storage images */
import { useId, useState } from "react";
import { deletePartner, savePartner } from "@/lib/admin/partner-actions";
import { describedBy, FieldShell, inputClass, SmallButton, StatusLine, SubmitButton, useAdminAction } from "../form-bits";
import { MediaPicker } from "../media/media-picker";

export type PartnerKindValue = "licence" | "association" | "partner" | "award";

export interface PartnerValue {
  id?: string;
  kind: PartnerKindValue;
  name: string;
  registration_no: string;
  url: string;
  logo_media_id: string | null;
  position: number;
  is_active: boolean;
  /** For the thumbnail only. */
  logo?: { url: string; alt: string } | null;
}

export const PARTNER_KIND_LABELS: Record<PartnerKindValue, string> = {
  licence: "Licence or registration",
  association: "Association membership",
  partner: "Partner",
  award: "Award",
};

const EMPTY: PartnerValue = {
  kind: "licence",
  name: "",
  registration_no: "",
  url: "",
  logo_media_id: null,
  position: 0,
  is_active: true,
  logo: null,
};

/** What the server action takes: the row's columns, without the thumbnail. */
const toInput = (v: PartnerValue) => ({
  id: v.id,
  kind: v.kind,
  name: v.name,
  registration_no: v.registration_no,
  url: v.url,
  logo_media_id: v.logo_media_id,
  position: v.position,
  is_active: v.is_active,
});

/** Add a licence, association, partner or award, or edit one in place. */
export function PartnerForm({ initial, onDone }: { initial?: PartnerValue; onDone?: () => void }) {
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const [v, setV] = useState<PartnerValue>(initial ?? EMPTY);
  const [picking, setPicking] = useState(false);
  const { pending, status, fields, run } = useAdminAction();
  const field = (name: keyof PartnerValue) => ({
    id: id(name),
    "aria-invalid": Boolean(fields[name]),
    "aria-describedby": describedBy(id(name), undefined, fields[name]),
  });

  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => savePartner(toInput(v)), {
          success: initial ? "Saved." : "Added. It shows on the about page now.",
          onOk: () => {
            if (!initial) setV(EMPTY);
            onDone?.();
          },
        });
      }}
    >
      <FieldShell id={id("kind")} label="Type" error={fields.kind}>
        <select {...field("kind")} className={inputClass} value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as PartnerKindValue })}>
          {Object.entries(PARTNER_KIND_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </FieldShell>
      <FieldShell id={id("name")} label="Name" error={fields.name}>
        <input {...field("name")} className={inputClass} required minLength={2} maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
      </FieldShell>
      <FieldShell id={id("registration_no")} label="Registration or membership number (optional)" error={fields.registration_no}>
        <input
          {...field("registration_no")}
          className={inputClass}
          maxLength={80}
          value={v.registration_no}
          onChange={(e) => setV({ ...v, registration_no: e.target.value })}
        />
      </FieldShell>
      <FieldShell id={id("url")} label="Website (optional)" error={fields.url}>
        <input {...field("url")} type="url" className={inputClass} placeholder="https://" value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} />
      </FieldShell>
      <FieldShell id={id("position")} label="Order" error={fields.position}>
        <input
          {...field("position")}
          type="number"
          min={0}
          max={999}
          className={`${inputClass} sm:max-w-32`}
          value={v.position}
          onChange={(e) => setV({ ...v, position: Number(e.target.value) })}
        />
      </FieldShell>
      <div className="space-y-1">
        <span className="text-sm font-medium">Logo (optional)</span>
        <div className="flex items-center gap-3">
          {v.logo ? <img src={v.logo.url} alt={v.logo.alt} className="h-12 w-auto max-w-32 rounded border bg-white object-contain p-1" /> : null}
          <SmallButton type="button" onClick={() => setPicking(true)}>
            {v.logo ? "Change logo" : "Choose logo"}
          </SmallButton>
          {v.logo ? (
            <SmallButton type="button" onClick={() => setV({ ...v, logo: null, logo_media_id: null })}>
              Remove logo
            </SmallButton>
          ) : null}
        </div>
        <MediaPicker
          open={picking}
          onOpenChange={setPicking}
          title="Choose a logo"
          onPick={(m) => {
            setV({ ...v, logo_media_id: m.id, logo: { url: m.url, alt: m.alt } });
            setPicking(false);
          }}
        />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" checked={v.is_active} onChange={(e) => setV({ ...v, is_active: e.target.checked })} />
        Show on the about page
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton pending={pending}>{initial ? "Save" : "Add"}</SubmitButton>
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
export function PartnerRowActions({ value }: { value: PartnerValue & { id: string } }) {
  const [editing, setEditing] = useState(false);
  const { pending, status, run } = useAdminAction();
  if (editing) {
    return (
      <div className="min-w-[32rem] rounded-lg border bg-white p-3 text-left">
        <PartnerForm initial={value} onDone={() => setEditing(false)} />
      </div>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <SmallButton onClick={() => setEditing(true)} aria-label={`Edit ${value.name}`}>
        Edit
      </SmallButton>
      <SmallButton
        className="text-destructive"
        disabled={pending}
        aria-label={`Delete ${value.name}`}
        onClick={() => {
          if (window.confirm(`Delete ${value.name}? It will disappear from the about page. To hide it for now, untick "Show on the about page" instead.`)) {
            run(() => deletePartner(value.id));
          }
        }}
      >
        Delete
      </SmallButton>
      <StatusLine status={status} className="sr-only" />
    </span>
  );
}
