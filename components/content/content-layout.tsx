import Image from "next/image";
import type { ReactNode } from "react";
import type { MediaRef } from "@/lib/data/pages";
import { Breadcrumbs, type Crumb } from "./breadcrumbs";

/**
 * Shared frame for content pages: breadcrumbs, one H1, optional hero image
 * (preloaded: it is the likely LCP element), main column and a sticky
 * sidebar. Bottom padding on phones leaves room for the sticky CTA bar.
 */
export function ContentLayout({
  crumbs,
  title,
  eyebrow,
  meta,
  hero,
  sidebar,
  children,
}: {
  crumbs: Crumb[];
  title: string;
  eyebrow?: ReactNode;
  meta?: ReactNode;
  hero?: MediaRef | null;
  sidebar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="pb-24 lg:pb-12">
      <div className="bg-gradient-to-b from-lagoon-50 to-white">
        <div className="container-page pt-6 pb-8">
          <Breadcrumbs items={crumbs} />
          {eyebrow && <div className="mt-6 text-sm font-semibold tracking-wide text-lagoon-700 uppercase">{eyebrow}</div>}
          <h1 className="mt-2 max-w-4xl text-3xl font-extrabold text-balance sm:text-4xl lg:text-5xl">{title}</h1>
          {meta && <div className="mt-3 text-sm text-muted-foreground">{meta}</div>}
        </div>
      </div>
      {hero && (
        <div className="container-page">
          <figure>
            <Image
              src={hero.url}
              alt={hero.alt}
              width={hero.width ?? 1600}
              height={hero.height ?? 900}
              priority
              sizes="(min-width: 1280px) 1216px, 100vw"
              className="aspect-[16/7] w-full rounded-2xl object-cover"
            />
            {hero.credit && <figcaption className="mt-1 text-xs text-muted-foreground">Photo: {hero.credit}</figcaption>}
          </figure>
        </div>
      )}
      <div className="container-page mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-12">{children}</div>
        {sidebar && <div className="min-w-0">{sidebar}</div>}
      </div>
    </div>
  );
}
