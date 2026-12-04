import Link from "next/link";
import { brandMark } from "@/lib/brand";
import { cn } from "@/lib/utils";
import { site } from "@/lib/site";

/** Wordmark: a sun over two waves. Decorative SVG; the link text names the site. */
export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn("inline-flex items-center gap-2 rounded-md font-heading whitespace-nowrap text-lg font-bold text-ink", className)}
    >
      <svg viewBox={brandMark.viewBox} className="size-8 shrink-0" aria-hidden="true" focusable="false">
        <circle {...brandMark.sun} className="fill-coral" />
        <path
          d={brandMark.waveTop}
          className="fill-none stroke-lagoon"
          strokeWidth={brandMark.strokeWidth}
          strokeLinecap="round"
        />
        <path
          d={brandMark.waveBottom}
          className="fill-none stroke-lagoon-700"
          strokeWidth={brandMark.strokeWidth}
          strokeLinecap="round"
        />
      </svg>
      <span>{site.name}</span>
    </Link>
  );
}
