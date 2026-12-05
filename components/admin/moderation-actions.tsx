"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { dismissReport, moderateUgc, respondToReview, setAutoApprove, setReviewVerification } from "@/lib/moderation/actions";

/*
 * Moderator controls for the queue. Each calls a server action and then
 * refreshes the page so the queue reflects the decision.
 */

const REASONS = [
  "It includes phone numbers, email addresses or other personal details. Please remove them and send it again.",
  "It doesn't describe your own visit. Reviews must be about first-hand experiences.",
  "It reads as an advertisement or contains promotional links.",
  "It contains abusive or offensive language. Please rewrite it and send it again.",
  "It repeats another review word for word.",
];

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, done?: string) =>
    start(async () => {
      setMessage(null);
      const res = await fn();
      if (!res.ok) setMessage(res.message ?? "That didn't work.");
      else {
        if (done) setMessage(done);
        router.refresh();
      }
    });
  return { pending, message, run };
}

export function DecisionBar({
  kind,
  id,
  status,
  canModerate,
}: {
  kind: "review" | "story";
  id: string;
  status: "pending" | "approved" | "rejected" | "removed";
  canModerate: boolean;
}) {
  const { pending, message, run } = useAction();
  const [mode, setMode] = useState<"rejected" | "removed" | null>(null);
  const [reason, setReason] = useState("");
  if (!canModerate) return null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {status !== "approved" ? (
          <Button
            type="button"
            disabled={pending}
            onClick={() => run(() => moderateUgc({ kind, id, decision: "approved" }))}
            className="bg-success text-white hover:bg-success/90"
          >
            Approve
          </Button>
        ) : null}
        {status === "pending" ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => setMode(mode === "rejected" ? null : "rejected")}>
            Reject…
          </Button>
        ) : null}
        {status !== "removed" ? (
          <Button type="button" variant="destructive" disabled={pending} onClick={() => setMode(mode === "removed" ? null : "removed")}>
            Remove…
          </Button>
        ) : null}
      </div>
      {mode ? (
        <form
          className="space-y-2 rounded-lg border bg-white p-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => moderateUgc({ kind, id, decision: mode, reason }));
          }}
        >
          <label className="block text-sm font-medium">
            {mode === "rejected" ? "Reason (sent to the author, who can edit and resend)" : "Reason for removal (sent to the author)"}
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              maxLength={500}
              rows={3}
              className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm font-normal"
            />
          </label>
          <div className="flex flex-wrap gap-1">
            {REASONS.map((r) => (
              <button key={r} type="button" onClick={() => setReason(r)} className="rounded-full border px-2 py-0.5 text-left text-xs hover:bg-muted">
                {r.split(".")[0]}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Never reject a review because it is negative.</p>
          <Button type="submit" disabled={pending || !reason.trim()} variant={mode === "removed" ? "destructive" : "default"}>
            {mode === "rejected" ? "Reject and tell the author" : "Remove and tell the author"}
          </Button>
        </form>
      ) : null}
      {message ? (
        <p role="status" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function ResponseForm({ reviewId, current }: { reviewId: string; current: string | null }) {
  const { pending, message, run } = useAction();
  const [body, setBody] = useState(current ?? "");
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-lagoon-700 hover:underline">
        {current ? "Edit our public reply" : "Reply publicly"}
      </button>
    );
  }
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => respondToReview({ reviewId, body }), "Reply saved.");
      }}
    >
      <label className="block text-sm font-medium">
        Public reply from Andaman Chalo
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm font-normal" />
      </label>
      <Button type="submit" disabled={pending || body.trim().length < 2}>
        Save reply
      </Button>
      {message ? <p className="text-sm">{message}</p> : null}
    </form>
  );
}

export function VerifyForm({ reviewId, verification, note }: { reviewId: string; verification: string; note: string | null }) {
  const { pending, message, run } = useAction();
  const [text, setText] = useState("");
  if (verification !== "none") {
    return (
      <div className="text-sm">
        <span className="font-semibold">Verified</span> ({verification.replace("_", " ")}){note ? `: ${note}` : ""}{" "}
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => setReviewVerification({ reviewId, verified: false }))}
          className="text-destructive underline"
        >
          Clear
        </button>
        {message ? <p className="text-destructive">{message}</p> : null}
      </div>
    );
  }
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => setReviewVerification({ reviewId, verified: true, note: text }));
      }}
    >
      <label className="text-sm">
        Verify by hand (note for the audit log)
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="e.g. Checked booking ref …" className="mt-1 block h-8 w-72 rounded border px-2 text-sm" />
      </label>
      <Button type="submit" variant="outline" disabled={pending || !text.trim()}>
        Mark verified
      </Button>
      {message ? <p className="w-full text-sm text-destructive">{message}</p> : null}
    </form>
  );
}

export function DismissReport({ id }: { id: string }) {
  const { pending, message, run } = useAction();
  return (
    <span>
      <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => dismissReport({ id }))}>
        Dismiss report
      </Button>
      {message ? <span className="ml-2 text-sm text-destructive">{message}</span> : null}
    </span>
  );
}

export function AutoApproveForm({ enabled, minTrustLevel }: { enabled: boolean; minTrustLevel: number }) {
  const { pending, message, run } = useAction();
  const [on, setOn] = useState(enabled);
  const [level, setLevel] = useState(minTrustLevel);
  return (
    <form
      className="flex flex-wrap items-center gap-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => setAutoApprove({ enabled: on, minTrustLevel: level }), "Saved.");
      }}
    >
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="size-4 accent-lagoon" />
        Auto-approve clean posts from trusted travellers
      </label>
      <label className="flex items-center gap-1">
        Minimum trust level
        <select value={level} onChange={(e) => setLevel(Number(e.target.value))} className="h-8 rounded border px-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" variant="outline" disabled={pending}>
        Save
      </Button>
      {message ? <span>{message}</span> : null}
    </form>
  );
}
