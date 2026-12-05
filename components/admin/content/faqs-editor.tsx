"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { deleteChild, moveChild, saveFaq } from "@/lib/admin/actions";
import type { ContentType } from "@/lib/admin/entities";
import type { AdminFaq } from "@/lib/admin/types";
import { FieldShell, inputClass, SmallButton, StatusLine, SubmitButton, useAdminAction } from "../form-bits";
import { VerifiedBadge } from "./verified-badge";

/*
 * The FAQs tab. Questions are phrased the way travellers ask them; answers
 * are short and direct (they become FAQPage structured data once they hold
 * no placeholders).
 */
export function FaqsEditor({ type, id, faqs }: { type: ContentType; id: string; faqs: AdminFaq[] }) {
  const [adding, setAdding] = useState(false);
  const owner = { type, id };
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Aim for 3 to 8 questions. Answers with a TODO-VERIFY placeholder are hidden on the live site and left out of structured data.
      </p>
      <ol className="space-y-3">
        {faqs.map((f, i) => (
          <li key={f.id}>
            <FaqCard owner={owner} faq={f} first={i === 0} last={i === faqs.length - 1} />
          </li>
        ))}
        {adding ? (
          <li>
            <FaqCard owner={owner} onDone={() => setAdding(false)} />
          </li>
        ) : null}
      </ol>
      {!adding ? (
        <button type="button" onClick={() => setAdding(true)} disabled={faqs.length >= 30} className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold hover:bg-muted">
          Add a question
        </button>
      ) : null}
    </div>
  );
}

function FaqCard({
  owner,
  faq,
  first,
  last,
  onDone,
}: {
  owner: { type: ContentType; id: string };
  faq?: AdminFaq;
  first?: boolean;
  last?: boolean;
  onDone?: () => void;
}) {
  const uid = useId();
  const [question, setQuestion] = useState(faq?.question ?? "");
  const [answer, setAnswer] = useState(faq?.answer ?? "");
  const [needs, setNeeds] = useState(faq?.needsVerification ?? true);
  const { pending, status, fields, run } = useAdminAction();
  const other = useAdminAction();

  const save = (markVerified: boolean) =>
    run(() => saveFaq(owner, { id: faq?.id, question, answer, needs_verification: needs, markVerified }), {
      success: markVerified ? "Saved and marked verified." : "Saved.",
      onOk: () => onDone?.(),
    });

  return (
    <form
      className="space-y-3 rounded-xl border bg-white p-3"
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted-foreground uppercase">{faq ? "Question" : "New question"}</span>
        {faq ? <VerifiedBadge verifiedAt={faq.verifiedAt} needsVerification={faq.needsVerification} /> : null}
      </div>
      <FieldShell id={`${uid}-q`} label="Question" error={fields.question} count={{ used: question.length, max: 250 }}>
        <input id={`${uid}-q`} className={inputClass} value={question} onChange={(e) => setQuestion(e.target.value)} required />
      </FieldShell>
      <FieldShell id={`${uid}-a`} label="Answer" error={fields.answer} count={{ used: answer.length, max: 1500 }}>
        <textarea id={`${uid}-a`} rows={4} className={inputClass} value={answer} onChange={(e) => setAnswer(e.target.value)} required />
      </FieldShell>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={needs} onChange={(e) => setNeeds(e.target.checked)} />
        Needs checking
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton pending={pending}>Save</SubmitButton>
        <button
          type="button"
          disabled={pending}
          onClick={() => save(true)}
          className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50"
        >
          Save and mark verified today
        </button>
        {faq ? (
          <span className="ml-auto flex gap-1">
            <SmallButton aria-label="Move question up" disabled={first || other.pending} onClick={() => other.run(() => moveChild(owner, "faq", faq.id, "up"))}>
              <ArrowUp className="size-3" aria-hidden />
            </SmallButton>
            <SmallButton aria-label="Move question down" disabled={last || other.pending} onClick={() => other.run(() => moveChild(owner, "faq", faq.id, "down"))}>
              <ArrowDown className="size-3" aria-hidden />
            </SmallButton>
            <SmallButton
              aria-label="Delete question"
              className="text-destructive"
              disabled={other.pending}
              onClick={() => {
                if (window.confirm("Delete this question? This can't be undone.")) other.run(() => deleteChild(owner, "faq", faq.id));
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
      <StatusLine status={status ?? other.status} />
    </form>
  );
}
