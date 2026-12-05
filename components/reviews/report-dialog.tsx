"use client";

import { Flag } from "lucide-react";
import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { currentPath, loginHref, useSessionUserId } from "@/lib/auth/use-session-user";
import { reportContent } from "@/lib/reviews/actions";
import { REPORT_REASON_LABELS, type ReportReason } from "@/lib/reviews/schema";

const REASONS = Object.entries(REPORT_REASON_LABELS) as [ReportReason, string][];

/**
 * "Report review" / "Report story". Reports go to the moderators' queue; one
 * report per person per post. Signed-in visitors only, which keeps the queue
 * free of drive-by spam.
 */
export function ReportDialog({ kind, id, triggerClassName }: { kind: "review" | "story"; id: string; triggerClassName?: string }) {
  const userId = useSessionUserId();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = (form: HTMLFormElement) => {
    const data = new FormData(form);
    start(async () => {
      const result = await reportContent({
        kind,
        id,
        reason: data.get("reason"),
        details: String(data.get("details") ?? "") || undefined,
      });
      setMessage(
        result.ok
          ? { ok: true, text: "Thank you. A moderator will look at it." }
          : { ok: result.error === "duplicate", text: result.message },
      );
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), o || setMessage(null))}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={triggerClassName ?? "inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-ink hover:underline"}
        >
          <Flag className="size-3.5" aria-hidden /> Report
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Report this {kind}</DialogTitle>
          <DialogDescription>
            Tell us what&apos;s wrong. We never remove a {kind} just because it&apos;s negative.
          </DialogDescription>
        </DialogHeader>
        {userId === null ? (
          <p className="text-sm">
            Please{" "}
            <Link href={loginHref(currentPath())} className="font-semibold text-lagoon-700 underline">
              log in
            </Link>{" "}
            to report a {kind}.
          </p>
        ) : message?.ok ? (
          <p role="status" className="text-sm">
            {message.text}
          </p>
        ) : (
          <form
            id={formId}
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit(e.currentTarget);
            }}
          >
            <fieldset className="space-y-1.5">
              <legend className="mb-1 text-sm font-medium">Reason</legend>
              {REASONS.map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="reason" value={value} required className="size-4 accent-lagoon" /> {label}
                </label>
              ))}
            </fieldset>
            <label className="block text-sm font-medium">
              Details (optional)
              <textarea name="details" maxLength={1000} rows={3} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 text-sm" />
            </label>
            {message ? (
              <p role="alert" className="text-sm text-destructive">
                {message.text}
              </p>
            ) : null}
            <Button type="submit" disabled={pending || userId === undefined} className="w-full">
              {pending ? "Sending…" : "Send report"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
