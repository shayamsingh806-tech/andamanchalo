import type { ReactNode } from "react";
import { anchorId } from "@/lib/content/rich-text";
import { cn } from "@/lib/utils";

/**
 * A titled page section with a stable anchor. Headings are written as the
 * questions travellers ask (AEO), so the anchor comes from the heading text.
 */
export function Section({
  title,
  id,
  level = 2,
  children,
  className,
  lead,
}: {
  title: string;
  id?: string;
  level?: 2 | 3;
  children: ReactNode;
  className?: string;
  /** One or two sentences directly under the heading: the direct answer. */
  lead?: ReactNode;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  const anchor = id ?? anchorId(title);
  return (
    <section aria-labelledby={anchor} className={cn("scroll-mt-24", className)}>
      <Heading id={anchor} className={level === 2 ? "text-2xl font-bold" : "text-xl font-semibold"}>
        {title}
      </Heading>
      {lead && <p className="mt-2 max-w-prose text-muted-foreground">{lead}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}
