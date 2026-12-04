import Link from "next/link";
import { cn } from "@/lib/utils";
import { site } from "@/lib/site";

/** Wordmark: a sun over two waves. Decorative SVG; the link text names the site. */
export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn("inline-flex items-center gap-2 rounded-md font-heading whitespace-nowrap text-lg font-bold text-ink", className)}
    >
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true" focusable="false">
        <circle cx="16" cy="12" r="6" className="fill-coral" />
        <path
          d="M3 20c3.2 0 3.2-2.5 6.5-2.5S12.7 20 16 20s3.3-2.5 6.5-2.5S25.8 20 29 20"
          className="fill-none stroke-lagoon"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M3 25.5c3.2 0 3.2-2.5 6.5-2.5s3.2 2.5 6.5 2.5 3.3-2.5 6.5-2.5 3.3 2.5 6.5 2.5"
          className="fill-none stroke-lagoon-700"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      <span>{site.name}</span>
    </Link>
  );
}
