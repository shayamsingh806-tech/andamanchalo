import { cn } from "cn";

/**
 * Suspense fallback: a pulsing block, like Skeleton, that screen readers
 * hear as "Loading…" (a plain Skeleton is silent). One per loading area;
 * use Skeleton inside it for extra shapes.
 */
export function LoadingBlock({ className, label = "Loading…" }: { className?: string; label?: string }) {
  return (
    <div role="status" className={cn("animate-pulse rounded-md bg-muted", className)}>
      <span className="sr-only">{label}</span>
    </div>
  );
}
