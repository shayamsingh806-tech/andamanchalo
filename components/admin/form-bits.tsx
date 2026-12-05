"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * Small shared pieces for the admin forms: a hook that runs a server action
 * and refreshes the page, labelled field wrappers and a status line that
 * screen readers announce.
 */

export type ActionOutcome = { ok: true; warning?: string } | { ok: false; message: string; fields?: Record<string, string> };

export interface Status {
  kind: "ok" | "error" | "warning";
  text: string;
}

export function useAdminAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<Status | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  function run<T extends ActionOutcome>(fn: () => Promise<T>, opts: { success?: string; refresh?: boolean; onOk?: (res: Extract<T, { ok: true }>) => void } = {}) {
    start(async () => {
      setStatus(null);
      let res: T;
      try {
        res = await fn();
      } catch (error) {
        console.error(error);
        setStatus({ kind: "error", text: "Something went wrong. Check your connection and try again." });
        return;
      }
      if (!res.ok) {
        setFields(res.fields ?? {});
        setStatus({ kind: "error", text: res.message });
        return;
      }
      setFields({});
      setStatus(res.warning ? { kind: "warning", text: res.warning } : opts.success ? { kind: "ok", text: opts.success } : null);
      opts.onOk?.(res as Extract<T, { ok: true }>);
      if (opts.refresh !== false) router.refresh();
    });
  }

  return { pending, status, setStatus, fields, run };
}

export function StatusLine({ status, className }: { status: Status | null; className?: string }) {
  return (
    <p
      role={status?.kind === "error" ? "alert" : "status"}
      className={cn(
        "text-sm",
        status?.kind === "error" && "font-medium text-destructive",
        status?.kind === "warning" && "font-medium text-amber-700",
        status?.kind === "ok" && "text-lagoon-700",
        className,
      )}
    >
      {status?.text}
    </p>
  );
}

export const inputClass =
  "w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus-visible:border-lagoon focus-visible:ring-2 focus-visible:ring-lagoon/30 aria-[invalid=true]:border-destructive";

export function FieldShell({
  id,
  label,
  hint,
  error,
  count,
  children,
  className,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  /** "42 / 60" style counter. */
  count?: { used: number; max: number };
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {count ? (
          <span className={cn("text-xs tabular-nums", count.used > count.max ? "font-semibold text-destructive" : "text-muted-foreground")}>
            {count.used} / {count.max}
          </span>
        ) : null}
      </div>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** aria-describedby for a field with optional hint and error. */
export const describedBy = (id: string, hint?: string, error?: string) =>
  [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;

export function SubmitButton({ pending, children, variant = "primary", ...props }: React.ComponentProps<"button"> & { pending?: boolean; variant?: "primary" | "secondary" | "danger" }) {
  return (
    <button
      type="submit"
      disabled={pending || props.disabled}
      className={cn(
        "inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50",
        variant === "primary" && "bg-lagoon-700 text-white hover:bg-lagoon",
        variant === "secondary" && "border bg-white hover:bg-muted",
        variant === "danger" && "border border-destructive/40 bg-white text-destructive hover:bg-destructive/10",
      )}
      {...props}
    >
      {pending ? "Saving…" : children}
    </button>
  );
}

export function SmallButton({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn("rounded-md border bg-white px-2 py-1 text-xs font-medium hover:bg-muted disabled:opacity-40", className)}
      {...props}
    />
  );
}
