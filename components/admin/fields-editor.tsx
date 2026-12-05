"use client";

/* eslint-disable @next/next/no-img-element -- admin thumbnails of our own storage images */
import type { JSONContent } from "@tiptap/react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { RichEditor } from "@/components/editor/rich-editor";
import type { RichDoc } from "@/lib/content/rich-text";
import type { FieldSpec, Option, OptionSource } from "@/lib/admin/fields";
import type { AdminMedia, EditorOptions } from "@/lib/admin/types";
import { cn } from "@/lib/utils";
import { describedBy, FieldShell, inputClass, SmallButton } from "./form-bits";
import { MediaPicker } from "./media/media-picker";

/*
 * Draws a form from FieldSpec descriptions (lib/admin/fields) over a plain
 * JSON value. Used by the page details forms and the fact block forms, so
 * lists, option pickers and validation messages work the same everywhere.
 */

type Value = Record<string, unknown>;

export interface FieldsContext {
  options: EditorOptions;
  /** Images known to the form (for thumbnails of chosen media ids). */
  media: Record<string, AdminMedia>;
  onMediaAdded: (m: AdminMedia) => void;
  /** Server errors by path ("rows.0.value"). */
  errors: Record<string, string>;
}

const resolveOptions = (o: readonly Option[] | OptionSource, ctx: FieldsContext): readonly Option[] => (typeof o === "string" ? ctx.options[o] : o);

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

export function FieldsEditor({
  fields,
  value,
  onChange,
  ctx,
  path = "",
}: {
  fields: readonly FieldSpec[];
  value: Value;
  onChange: (next: Value) => void;
  ctx: FieldsContext;
  path?: string;
}) {
  return (
    <div className="space-y-4">
      {fields.map((spec) => (
        <Field key={spec.key} spec={spec} value={value} onChange={onChange} ctx={ctx} path={path} />
      ))}
    </div>
  );
}

function Field({ spec, value, onChange, ctx, path }: { spec: FieldSpec; value: Value; onChange: (next: Value) => void; ctx: FieldsContext; path: string }) {
  const uid = useId();
  const id = `${uid}-${spec.key}`;
  const set = (v: unknown) => onChange({ ...value, [spec.key]: v });
  const fieldPath = path ? `${path}.${spec.key}` : spec.key;
  const error = spec.kind === "row" ? undefined : ctx.errors[fieldPath];
  const current = value[spec.key];

  switch (spec.kind) {
    case "row":
      return (
        <div className={cn("grid gap-4", spec.fields.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
          {spec.fields.map((f) => (
            <Field key={f.key} spec={f} value={value} onChange={onChange} ctx={ctx} path={path} />
          ))}
        </div>
      );

    case "text": {
      const text = typeof current === "string" ? current : current == null ? "" : String(current);
      const props = {
        id,
        value: text,
        maxLength: spec.max ? spec.max + 50 : undefined,
        placeholder: spec.placeholder,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy(id, spec.hint, error),
        className: inputClass,
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(e.target.value),
      };
      return (
        <FieldShell
          id={id}
          label={spec.label + (spec.required ? "" : "")}
          hint={spec.hint}
          error={error}
          count={spec.max && (spec.rows || text.length > spec.max * 0.7) ? { used: text.length, max: spec.max } : undefined}
        >
          {spec.rows ? <textarea {...props} rows={spec.rows} /> : <input type="text" {...props} required={spec.required} />}
        </FieldShell>
      );
    }

    case "date":
      return (
        <FieldShell id={id} label={spec.label} hint={spec.hint} error={error}>
          <input
            id={id}
            type="date"
            className={inputClass}
            value={typeof current === "string" ? current : ""}
            onChange={(e) => set(e.target.value || null)}
            aria-invalid={Boolean(error)}
          />
        </FieldShell>
      );

    case "number":
      return (
        <FieldShell id={id} label={spec.label} hint={spec.hint} error={error}>
          <input
            id={id}
            type="number"
            inputMode="decimal"
            className={inputClass}
            min={spec.min}
            max={spec.max}
            step={spec.step ?? "any"}
            value={current == null || current === "" ? "" : String(current)}
            onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy(id, spec.hint, error)}
          />
        </FieldShell>
      );

    case "boolean":
      return (
        <div>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={Boolean(current)} onChange={(e) => set(e.target.checked)} />
            {spec.label}
          </label>
          {spec.hint ? <p className="mt-1 text-xs text-muted-foreground">{spec.hint}</p> : null}
        </div>
      );

    case "tristate":
      return (
        <FieldShell id={id} label={spec.label} hint={spec.hint} error={error}>
          <select
            id={id}
            className={inputClass}
            value={current === true ? "yes" : current === false ? "no" : ""}
            onChange={(e) => set(e.target.value === "yes" ? true : e.target.value === "no" ? false : null)}
          >
            <option value="">Not known</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </FieldShell>
      );

    case "select": {
      const options = resolveOptions(spec.options, ctx);
      return (
        <FieldShell id={id} label={spec.label} hint={spec.hint} error={error}>
          <select
            id={id}
            className={inputClass}
            value={current == null ? "" : String(current)}
            onChange={(e) => {
              const v = e.target.value;
              set(v === "" ? null : spec.numeric ? Number(v) : v);
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy(id, spec.hint, error)}
          >
            {spec.empty !== undefined || current == null ? <option value="">{spec.empty ?? "Choose…"}</option> : null}
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </FieldShell>
      );
    }

    case "checkboxes": {
      const options = resolveOptions(spec.options, ctx);
      const chosen = new Set((Array.isArray(current) ? current : []).map(String));
      const toggle = (v: string, on: boolean) => {
        const next = options.filter((o) => (o.value === v ? on : chosen.has(o.value))).map((o) => (spec.numeric ? Number(o.value) : o.value));
        set(next);
      };
      return (
        <fieldset className="space-y-1" aria-describedby={describedBy(id, spec.hint, error)}>
          <legend className="text-sm font-medium">{spec.label}</legend>
          {options.length === 0 ? <p className="text-sm text-muted-foreground">None available yet.</p> : null}
          <div className="flex max-h-56 flex-wrap gap-x-4 gap-y-1 overflow-y-auto">
            {options.map((o) => (
              <label key={o.value} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={chosen.has(o.value)} onChange={(e) => toggle(o.value, e.target.checked)} />
                {o.label}
              </label>
            ))}
          </div>
          {spec.hint ? (
            <p id={`${id}-hint`} className="text-xs text-muted-foreground">
              {spec.hint}
            </p>
          ) : null}
          {error ? (
            <p id={`${id}-error`} className="text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </fieldset>
      );
    }

    case "strings": {
      const list = (Array.isArray(current) ? current : []).map((v) => (v == null ? "" : String(v)));
      const max = spec.max ?? 50;
      return (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{spec.label}</legend>
          {spec.hint ? <p className="text-xs text-muted-foreground">{spec.hint}</p> : null}
          {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
          <ol className="space-y-2">
            {list.map((item, i) => {
              const itemId = `${id}-${i}`;
              const itemError = ctx.errors[`${fieldPath}.${i}`];
              const update = (v: string) => set(list.map((x, j) => (j === i ? v : x)));
              return (
                <li key={i} className="flex items-start gap-2">
                  <label htmlFor={itemId} className="sr-only">
                    {spec.itemLabel} {i + 1}
                  </label>
                  {spec.rows ? (
                    <textarea id={itemId} rows={spec.rows} className={inputClass} value={item} onChange={(e) => update(e.target.value)} aria-invalid={Boolean(itemError)} />
                  ) : (
                    <input id={itemId} className={inputClass} value={item} onChange={(e) => update(e.target.value)} aria-invalid={Boolean(itemError)} />
                  )}
                  <ItemControls
                    label={`${spec.itemLabel} ${i + 1}`}
                    onUp={i > 0 ? () => set(move(list, i, i - 1)) : undefined}
                    onDown={i < list.length - 1 ? () => set(move(list, i, i + 1)) : undefined}
                    onRemove={() => set(list.filter((_, j) => j !== i))}
                  />
                </li>
              );
            })}
          </ol>
          <SmallButton onClick={() => set([...list, ""])} disabled={list.length >= max}>
            <Plus className="mr-1 inline size-3" aria-hidden />
            Add {spec.itemLabel.toLowerCase()}
          </SmallButton>
        </fieldset>
      );
    }

    case "objects": {
      const list = (Array.isArray(current) ? current : []) as Value[];
      const max = spec.max ?? 50;
      return (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{spec.label}</legend>
          {spec.hint ? <p className="text-xs text-muted-foreground">{spec.hint}</p> : null}
          {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
          <ol className="space-y-3">
            {list.map((item, i) => (
              <li key={i} className="rounded-lg border bg-white p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground uppercase">
                    {spec.itemLabel} {i + 1}
                  </span>
                  <ItemControls
                    label={`${spec.itemLabel} ${i + 1}`}
                    onUp={i > 0 ? () => set(move(list, i, i - 1)) : undefined}
                    onDown={i < list.length - 1 ? () => set(move(list, i, i + 1)) : undefined}
                    onRemove={() => set(list.filter((_, j) => j !== i))}
                  />
                </div>
                <FieldsEditor
                  fields={spec.fields}
                  value={item ?? {}}
                  onChange={(next) => set(list.map((x, j) => (j === i ? next : x)))}
                  ctx={ctx}
                  path={`${fieldPath}.${i}`}
                />
              </li>
            ))}
          </ol>
          <SmallButton onClick={() => set([...list, {}])} disabled={list.length >= max}>
            <Plus className="mr-1 inline size-3" aria-hidden />
            Add {spec.itemLabel.toLowerCase()}
          </SmallButton>
        </fieldset>
      );
    }

    case "table":
      return <TableField value={value} onChange={onChange} ctx={ctx} />;

    case "doc":
      return (
        <div className="space-y-1">
          <p id={`${id}-label`} className="text-sm font-medium">
            {spec.label}
          </p>
          <RichEditor
            initial={(current as RichDoc | null) ?? null}
            onChange={(doc: JSONContent) => set(doc)}
            labelId={`${id}-label`}
            headings={spec.headings}
            code
            minHeightClass="min-h-40"
          />
          {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
        </div>
      );

    case "media":
      return <MediaListField spec={spec} ids={(Array.isArray(current) ? current : []) as string[]} onChange={set} ctx={ctx} error={error} />;
  }
}

function ItemControls({ label, onUp, onDown, onRemove }: { label: string; onUp?: () => void; onDown?: () => void; onRemove: () => void }) {
  return (
    <div className="flex shrink-0 gap-1">
      <SmallButton onClick={onUp} disabled={!onUp} aria-label={`Move ${label} up`}>
        <ArrowUp className="size-3" aria-hidden />
      </SmallButton>
      <SmallButton onClick={onDown} disabled={!onDown} aria-label={`Move ${label} down`}>
        <ArrowDown className="size-3" aria-hidden />
      </SmallButton>
      <SmallButton onClick={onRemove} aria-label={`Remove ${label}`} className="text-destructive">
        <Trash2 className="size-3" aria-hidden />
      </SmallButton>
    </div>
  );
}

/** The table block: a caption, header cells and rows of cells. */
function TableField({ value, onChange, ctx }: { value: Value; onChange: (next: Value) => void; ctx: FieldsContext }) {
  const uid = useId();
  const columns = (Array.isArray(value.columns) ? value.columns : []).map(String);
  const rows = (Array.isArray(value.rows) ? value.rows : []).map((r) => (Array.isArray(r) ? r.map(String) : []));
  const width = Math.max(1, columns.length);
  const setTable = (next: { columns?: string[]; rows?: string[][]; caption?: string }) => onChange({ ...value, ...next });
  const cell = (r: number, c: number) => rows[r]?.[c] ?? "";
  const setCell = (r: number, c: number, v: string) =>
    setTable({ rows: rows.map((row, i) => (i === r ? Array.from({ length: width }, (_, j) => (j === c ? v : (row[j] ?? ""))) : row)) });

  return (
    <div className="space-y-3">
      <FieldShell id={`${uid}-caption`} label="Caption (optional)" error={ctx.errors.caption}>
        <input
          id={`${uid}-caption`}
          className={inputClass}
          value={typeof value.caption === "string" ? value.caption : ""}
          onChange={(e) => setTable({ caption: e.target.value })}
        />
      </FieldShell>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-sm">
          <thead>
            <tr>
              {columns.map((col, c) => (
                <th key={c} scope="col" className="min-w-36 align-bottom">
                  <label className="sr-only" htmlFor={`${uid}-h${c}`}>
                    Column {c + 1} heading
                  </label>
                  <input
                    id={`${uid}-h${c}`}
                    className={cn(inputClass, "font-semibold")}
                    value={col}
                    placeholder={`Column ${c + 1}`}
                    onChange={(e) => setTable({ columns: columns.map((x, j) => (j === c ? e.target.value : x)) })}
                  />
                </th>
              ))}
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((_, r) => (
              <tr key={r}>
                {columns.map((__, c) => (
                  <td key={c}>
                    <label className="sr-only" htmlFor={`${uid}-${r}-${c}`}>
                      Row {r + 1}, {columns[c] || `column ${c + 1}`}
                    </label>
                    <input id={`${uid}-${r}-${c}`} className={inputClass} value={cell(r, c)} onChange={(e) => setCell(r, c, e.target.value)} />
                  </td>
                ))}
                <td>
                  <SmallButton aria-label={`Remove row ${r + 1}`} onClick={() => setTable({ rows: rows.filter((__, i) => i !== r) })} className="text-destructive">
                    <Trash2 className="size-3" aria-hidden />
                  </SmallButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <SmallButton onClick={() => setTable({ rows: [...rows, Array(width).fill("")] })} disabled={rows.length >= 50}>
          Add row
        </SmallButton>
        <SmallButton onClick={() => setTable({ columns: [...columns, ""], rows: rows.map((r) => [...r, ""]) })} disabled={columns.length >= 8}>
          Add column
        </SmallButton>
        <SmallButton
          onClick={() => setTable({ columns: columns.slice(0, -1), rows: rows.map((r) => r.slice(0, columns.length - 1)) })}
          disabled={columns.length <= 1}
        >
          Remove last column
        </SmallButton>
      </div>
      {ctx.errors.rows || ctx.errors.columns ? <p className="text-xs font-medium text-destructive">{ctx.errors.rows ?? ctx.errors.columns}</p> : null}
    </div>
  );
}

/** An ordered list of images chosen from the library. */
function MediaListField({
  spec,
  ids,
  onChange,
  ctx,
  error,
}: {
  spec: Extract<FieldSpec, { kind: "media" }>;
  ids: string[];
  onChange: (ids: string[]) => void;
  ctx: FieldsContext;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{spec.label}</p>
      {spec.hint ? <p className="text-xs text-muted-foreground">{spec.hint}</p> : null}
      {ids.length === 0 ? <p className="text-sm text-muted-foreground">No images yet.</p> : null}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {ids.map((mid, i) => {
          const m = ctx.media[mid];
          return (
            <li key={mid} className="rounded-lg border bg-white p-1.5">
              {m ? <img src={m.url} alt="" className="aspect-[4/3] w-full rounded object-cover" /> : <div className="aspect-[4/3] rounded bg-muted" />}
              <p className="mt-1 line-clamp-2 text-xs">{m?.alt ?? "Image not found"}</p>
              <div className="mt-1 flex gap-1">
                <SmallButton aria-label={`Move image ${i + 1} earlier`} disabled={i === 0} onClick={() => onChange(move(ids, i, i - 1))}>
                  <ArrowLeft className="size-3" aria-hidden />
                </SmallButton>
                <SmallButton aria-label={`Move image ${i + 1} later`} disabled={i === ids.length - 1} onClick={() => onChange(move(ids, i, i + 1))}>
                  <ArrowRight className="size-3" aria-hidden />
                </SmallButton>
                <SmallButton aria-label={`Remove image ${i + 1}`} className="text-destructive" onClick={() => onChange(ids.filter((x) => x !== mid))}>
                  <Trash2 className="size-3" aria-hidden />
                </SmallButton>
              </div>
            </li>
          );
        })}
      </ul>
      <SmallButton onClick={() => setOpen(true)} disabled={ids.length >= spec.max}>
        <Plus className="mr-1 inline size-3" aria-hidden />
        Add image
      </SmallButton>
      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
      <MediaPicker
        open={open}
        onOpenChange={setOpen}
        onPick={(m) => {
          ctx.onMediaAdded(m);
          if (!ids.includes(m.id)) onChange([...ids, m.id]);
          setOpen(false);
        }}
      />
    </div>
  );
}
