"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { deleteMyAccount } from "@/lib/account/actions";
import { DELETE_CONFIRMATION } from "@/lib/account/constants";
import { routes } from "@/lib/routes";

/**
 * "Delete my account": a button that opens a confirmation form. The
 * visitor types DELETE; on success the session cookies are already cleared,
 * so we go to the home page and refresh it as a signed-out visitor.
 */
export function DeleteAccount() {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => input.current?.focus());
        }}
        className="inline-flex h-11 items-center rounded-lg border border-destructive/50 px-5 font-semibold text-destructive hover:bg-destructive/10"
      >
        Delete my account
      </button>
    );
  }

  return (
    <form
      className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4"
      aria-labelledby={`${uid}-title`}
      onSubmit={(e) => {
        e.preventDefault();
        const confirm = new FormData(e.currentTarget).get("confirm");
        start(async () => {
          const res = await deleteMyAccount({ confirm: typeof confirm === "string" ? confirm : "" });
          if (!res.ok) return setError(res.message);
          router.replace(routes.home);
          router.refresh();
        });
      }}
    >
      <h3 id={`${uid}-title`} className="font-semibold">
        Delete your account permanently?
      </h3>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>Your profile, saved trips, reviews, stories, photos and votes are deleted. This can&apos;t be undone.</li>
        <li>
          Enquiries and quote requests you sent are kept as business records, no longer linked to you, and anonymised later
          (see the privacy policy).
        </li>
        <li>Download your data first if you want a copy.</li>
      </ul>
      <div className="space-y-1">
        <label htmlFor={`${uid}-confirm`} className="text-sm font-medium">
          Type {DELETE_CONFIRMATION} to confirm
        </label>
        <input
          ref={input}
          id={`${uid}-confirm`}
          name="confirm"
          required
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${uid}-error` : undefined}
          className="block h-11 w-full max-w-xs rounded-lg border bg-white px-3 text-sm"
        />
      </div>
      {error ? (
        <p id={`${uid}-error`} role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 items-center rounded-lg bg-destructive px-5 font-semibold text-white hover:bg-destructive/90 disabled:opacity-60"
        >
          {pending ? "Deleting…" : "Delete my account permanently"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm font-medium text-muted-foreground hover:underline">
          Cancel
        </button>
      </div>
    </form>
  );
}
