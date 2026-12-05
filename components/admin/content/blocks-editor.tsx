"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { deleteChild, moveChild, saveBlock } from "@/lib/admin/actions";
import type { ContentType } from "@/lib/admin/entities";
import { BLOCK_FIELDS, BLOCK_HINTS, BLOCK_LABELS, emptyBlockData, pickFields, sourcesField } from "@/lib/admin/fields";
import type { AdminBlock, AdminMedia, EditorOptions } from "@/lib/admin/types";
import type { BlockType } from "@/lib/content/blocks";
import { Constants } from "@/lib/supabase/database.types";
import { FieldsEditor } from "../fields-editor";
import { FieldShell, inputClass, SmallButton, StatusLine, SubmitButton, useAdminAction } from "../form-bits";
import { VerifiedBadge } from "./verified-badge";

/*
 * The Fact blocks tab: quick answer, key facts, best time, tip boxes,
 * tables, galleries, maps and the rest, in page order. Each block saves on
 * its own; "Save and mark verified" stamps today's date (refused while a
 * TODO-VERIFY placeholder remains).
 */

const BLOCK_TYPES = Constants.public.Enums.block_type;

export function BlocksEditor({
  type,
  id,
  blocks,
  media,
  options,
}: {
  type: ContentType;
  id: string;
  blocks: AdminBlock[];
  media: Record<string, AdminMedia>;
  options: EditorOptions;
}) {
  const uid = useId();
  const [adding, setAdding] = useState<BlockType | null>(null);
  const [choice, setChoice] = useState<BlockType>("key_facts");
  const [known, setKnown] = useState(media);
  const owner = { type, id };
  const addMedia = (m: AdminMedia) => setKnown((k) => ({ ...k, [m.id]: m }));

  return (
    <div className="space-y-4">
      {blocks.length === 0 && !adding ? <p className="text-sm text-muted-foreground">No fact blocks yet.</p> : null}
      <ol className="space-y-3">
        {blocks.map((b, i) => (
          <li key={b.id}>
            <BlockCard
              owner={owner}
              block={b}
              type={b.type}
              first={i === 0}
              last={i === blocks.length - 1}
              media={known}
              onMediaAdded={addMedia}
              options={options}
            />
          </li>
        ))}
        {adding ? (
          <li>
            <BlockCard owner={owner} type={adding} media={known} onMediaAdded={addMedia} options={options} onDone={() => setAdding(null)} />
          </li>
        ) : null}
      </ol>
      {!adding ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed bg-white p-3">
          <div className="space-y-1">
            <label htmlFor={`${uid}-type`} className="text-sm font-medium">
              Add a block
            </label>
            <select id={`${uid}-type`} className={inputClass} value={choice} onChange={(e) => setChoice(e.target.value as BlockType)}>
              {BLOCK_TYPES.map((t) => (
                <option key={t} value={t}>
                  {BLOCK_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <button type="button" onClick={() => setAdding(choice)} className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold hover:bg-muted">
            Add
          </button>
        </div>
      ) : null}
    </div>
  );
}

function BlockCard({
  owner,
  block,
  type,
  first,
  last,
  media,
  onMediaAdded,
  options,
  onDone,
}: {
  owner: { type: ContentType; id: string };
  block?: AdminBlock;
  type: BlockType;
  first?: boolean;
  last?: boolean;
  media: Record<string, AdminMedia>;
  onMediaAdded: (m: AdminMedia) => void;
  options: EditorOptions;
  /** New blocks: called after saving or cancelling. */
  onDone?: () => void;
}) {
  const uid = useId();
  const fields = BLOCK_FIELDS[type];
  const [heading, setHeading] = useState(block?.heading ?? "");
  const [data, setData] = useState<Record<string, unknown>>(
    block && block.data && typeof block.data === "object" && !Array.isArray(block.data) ? (block.data as Record<string, unknown>) : emptyBlockData(type),
  );
  const [sources, setSources] = useState<Record<string, unknown>>({ sources: block?.sources ?? [] });
  const [needs, setNeeds] = useState(block?.needsVerification ?? true);
  const { pending, status, fields: errors, run } = useAdminAction();
  const removeAction = useAdminAction();

  const save = (markVerified: boolean) =>
    run(
      () =>
        saveBlock(owner, {
          id: block?.id,
          block_type: type,
          heading,
          data: fields.length ? pickFields(fields, data) : {},
          sources: sources.sources,
          needs_verification: needs,
          markVerified,
        }),
      { success: markVerified ? "Saved and marked verified." : "Saved.", onOk: () => onDone?.() },
    );

  const title = `${BLOCK_LABELS[type]}${block?.heading ? `: ${block.heading}` : ""}`;
  return (
    <details open={!block} className="rounded-xl border bg-white">
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-3">
        <span className="font-semibold">{block ? title : `New block: ${BLOCK_LABELS[type]}`}</span>
        {block ? <VerifiedBadge verifiedAt={block.verifiedAt} needsVerification={block.needsVerification} /> : null}
      </summary>
      <form
        className="space-y-4 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
      >
        {BLOCK_HINTS[type] ? <p className="text-sm text-muted-foreground">{BLOCK_HINTS[type]}</p> : null}
        <FieldShell id={`${uid}-heading`} label="Heading (optional)" hint="Phrase it as the question readers ask, e.g. How do I get to Neil Island?" error={errors.heading}>
          <input id={`${uid}-heading`} className={inputClass} value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={200} />
        </FieldShell>
        {fields.length ? (
          <FieldsEditor fields={fields} value={data} onChange={setData} ctx={{ options, media, onMediaAdded, errors }} />
        ) : null}
        {type !== "map" && type !== "gallery" ? (
          <FieldsEditor fields={[sourcesField]} value={sources} onChange={setSources} ctx={{ options, media, onMediaAdded, errors }} />
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={needs} onChange={(e) => setNeeds(e.target.checked)} />
          Needs checking (shows on the stale content report)
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <SubmitButton pending={pending}>Save</SubmitButton>
          {type !== "map" && type !== "gallery" ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => save(true)}
              className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50"
            >
              Save and mark verified today
            </button>
          ) : null}
          {block ? (
            <span className="ml-auto flex gap-1">
              <SmallButton aria-label="Move block up" disabled={first || removeAction.pending} onClick={() => removeAction.run(() => moveChild(owner, "block", block.id, "up"))}>
                <ArrowUp className="size-3" aria-hidden />
              </SmallButton>
              <SmallButton aria-label="Move block down" disabled={last || removeAction.pending} onClick={() => removeAction.run(() => moveChild(owner, "block", block.id, "down"))}>
                <ArrowDown className="size-3" aria-hidden />
              </SmallButton>
              <SmallButton
                aria-label="Delete block"
                className="text-destructive"
                disabled={removeAction.pending}
                onClick={() => {
                  if (window.confirm(`Delete the "${title}" block? This can't be undone.`)) removeAction.run(() => deleteChild(owner, "block", block.id));
                }}
              >
                <Trash2 className="size-3" aria-hidden />
              </SmallButton>
            </span>
          ) : (
            <button type="button" onClick={onDone} className="text-sm font-medium text-muted-foreground hover:underline">
              Cancel
            </button>
          )}
        </div>
        <StatusLine status={status ?? removeAction.status} />
      </form>
    </details>
  );
}
