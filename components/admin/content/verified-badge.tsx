import { STALE_MONTHS } from "@/lib/admin/seo-check";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "Verified 4 Dec 2026", "Needs checking" or "Never verified", with stale dates flagged. */
export function VerifiedBadge({ verifiedAt, needsVerification }: { verifiedAt: string | null; needsVerification: boolean }) {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - STALE_MONTHS);
  const stale = verifiedAt ? new Date(verifiedAt) < cutoff : false;
  const label = needsVerification
    ? verifiedAt
      ? `Needs checking (last verified ${formatDate(verifiedAt)})`
      : "Needs checking"
    : verifiedAt
      ? `Verified ${formatDate(verifiedAt)}${stale ? " (stale)" : ""}`
      : "Never verified";
  const ok = !needsVerification && verifiedAt && !stale;
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-semibold",
        ok ? "bg-lagoon-50 text-lagoon-700" : "bg-amber-50 text-amber-800",
      )}
    >
      {label}
    </span>
  );
}
