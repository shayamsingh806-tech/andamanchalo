import { Award, BadgeCheck } from "lucide-react";
import { BADGE_LABELS } from "@/lib/reviews/types";
import { cn } from "@/lib/utils";

/** "Verified traveller": the review is linked to a trip we arranged, or an admin checked it. */
export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success", className)}
      title="This traveller's trip was arranged through us, or our team checked their visit."
    >
      <BadgeCheck className="size-3.5" aria-hidden /> Verified traveller
    </span>
  );
}

/**
 * A contributor badge such as "Top contributor". Unknown badge keys render
 * nothing. On reviews, "Verified traveller" is shown per review instead
 * (VerifiedBadge), so it appears here only with `showAll` (profiles).
 */
export function BadgeChip({ badge, className, showAll = false }: { badge: string; className?: string; showAll?: boolean }) {
  const label = BADGE_LABELS[badge];
  if (!label || (badge === "verified_traveller" && !showAll)) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-coral/10 px-2 py-0.5 text-xs font-semibold text-ink", className)}>
      <Award className="size-3.5 text-coral" aria-hidden /> {label}
    </span>
  );
}
