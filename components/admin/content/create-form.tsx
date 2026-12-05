"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { createContent } from "@/lib/admin/actions";
import { CONTENT_TYPE_INFO, slugify, type ContentType } from "@/lib/admin/entities";
import type { EditorOptions, Option } from "@/lib/admin/types";
import { routes } from "@/lib/routes";
import { Constants } from "@/lib/supabase/database.types";
import { describedBy, FieldShell, inputClass, StatusLine, SubmitButton, useAdminAction } from "../form-bits";

/** Where a new page of each type sits in the tree. */
const PARENT: Partial<Record<ContentType, { label: string; source: keyof EditorOptions }>> = {
  region: { label: "Country", source: "countries" },
  place: { label: "Region", source: "regions" },
  attraction: { label: "Place", source: "places" },
  activity: { label: "Place", source: "places" },
  itinerary: { label: "Region", source: "regions" },
};

const POI_CATEGORIES = Constants.public.Enums.poi_category;

/** A new page starts as a draft with just a name and address; the editor opens next. */
export function CreateForm({ type, options }: { type: ContentType; options: EditorOptions }) {
  const uid = useId();
  const router = useRouter();
  const info = CONTENT_TYPE_INFO[type];
  const parent = PARENT[type];
  const parents: Option[] = parent ? options[parent.source] : [];
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [parentId, setParentId] = useState(parents.length === 1 ? parents[0].value : "");
  const [category, setCategory] = useState(type === "guide" ? "planning" : "other");
  const [days, setDays] = useState(3);
  const { pending, status, fields, run } = useAdminAction();

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            createContent({
              type,
              name,
              slug,
              parent_id: parent ? parentId || null : null,
              category: type === "attraction" || type === "activity" || type === "guide" ? category : null,
              days: type === "itinerary" ? days : null,
            }),
          { refresh: false, onOk: (res) => router.push(routes.adminEdit(type, res.id)) },
        );
      }}
    >
      <FieldShell id={`${uid}-name`} label={info.nameColumn === "title" ? "Title" : "Name"} error={fields.name}>
        <input
          id={`${uid}-name`}
          className={inputClass}
          value={name}
          required
          minLength={2}
          maxLength={160}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
          aria-invalid={Boolean(fields.name)}
        />
      </FieldShell>
      <FieldShell id={`${uid}-slug`} label="Address (slug)" hint="Lowercase words joined by hyphens." error={fields.slug}>
        <input
          id={`${uid}-slug`}
          className={inputClass}
          value={slug}
          required
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value);
          }}
          aria-describedby={describedBy(`${uid}-slug`, "hint", fields.slug)}
          aria-invalid={Boolean(fields.slug)}
        />
      </FieldShell>
      {parent ? (
        <FieldShell id={`${uid}-parent`} label={parent.label} error={fields.parent_id}>
          <select id={`${uid}-parent`} className={inputClass} value={parentId} required onChange={(e) => setParentId(e.target.value)}>
            <option value="">Choose…</option>
            {parents.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </FieldShell>
      ) : null}
      {type === "attraction" || type === "activity" ? (
        <FieldShell id={`${uid}-category`} label="Category" error={fields.category}>
          <select id={`${uid}-category`} className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
            {POI_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </FieldShell>
      ) : null}
      {type === "guide" ? (
        <FieldShell id={`${uid}-category`} label="Category" hint="Lowercase with hyphens, e.g. planning, getting-around." error={fields.category}>
          <input
            id={`${uid}-category`}
            className={inputClass}
            value={category}
            pattern="[a-z0-9-]{2,40}"
            onChange={(e) => setCategory(e.target.value)}
            aria-describedby={describedBy(`${uid}-category`, "hint", fields.category)}
          />
        </FieldShell>
      ) : null}
      {type === "itinerary" ? (
        <FieldShell id={`${uid}-days`} label="Days" error={fields.days}>
          <input id={`${uid}-days`} type="number" min={1} max={21} className={inputClass} value={days} onChange={(e) => setDays(Number(e.target.value))} />
        </FieldShell>
      ) : null}
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton pending={pending}>Create draft</SubmitButton>
        <StatusLine status={status} />
      </div>
    </form>
  );
}
