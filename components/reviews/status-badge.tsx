import type { UgcStatus } from "@/lib/reviews/mine";
import { cn } from "@/lib/utils";

const LABELS: Record<UgcStatus, string> = {
  pending: "Waiting for moderation",
  approved: "Published",
  rejected: "Not published",
  removed: "Removed",
};

const STYLES: Record<UgcStatus, string> = {
  pending: "bg-amber-50 text-amber-800",
  approved: "bg-lagoon-50 text-lagoon-700",
  rejected: "bg-destructive/10 text-destructive",
  removed: "bg-muted text-muted-foreground",
};

/** Moderation status of the traveller's own review or story. */
export function UgcStatusBadge({ status }: { status: UgcStatus }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-semibold", STYLES[status])}>{LABELS[status]}</span>;
}
