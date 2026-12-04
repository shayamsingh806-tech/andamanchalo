import { CalendarCheck, CircleAlert } from "lucide-react";
import { showTodos } from "@/lib/content/todo";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * "Last verified: {date}" under every factual block (spec §6). Blocks that
 * have never been verified show a warning in development only; production
 * shows nothing rather than implying a check that has not happened.
 */
export function LastVerified({ verifiedAt, className }: { verifiedAt: string | null; className?: string }) {
  if (verifiedAt) {
    return (
      <p className={cn("mt-3 flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
        <CalendarCheck className="size-3.5" aria-hidden />
        Last verified: <time dateTime={verifiedAt}>{formatDate(verifiedAt)}</time>
      </p>
    );
  }
  if (!showTodos) return null;
  return (
    <p className={cn("mt-3 flex items-center gap-1.5 text-xs text-warning", className)}>
      <CircleAlert className="size-3.5" aria-hidden />
      Not yet verified (editors: verify and set the date in admin)
    </p>
  );
}
