import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** Read-only star rating, e.g. 4 of 5 filled. The label is for screen readers. */
export function RatingStars({ value, size = "sm", className }: { value: number; size?: "sm" | "md"; className?: string }) {
  const rounded = Math.round(value);
  const icon = size === "md" ? "size-5" : "size-4";
  return (
    <span className={cn("inline-flex gap-0.5", className)} role="img" aria-label={`${value.toFixed(value % 1 ? 1 : 0)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cn(icon, n <= rounded ? "fill-coral text-coral" : "text-border")} aria-hidden />
      ))}
    </span>
  );
}
