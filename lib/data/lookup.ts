import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { notFound, permanentRedirect } from "next/navigation";
import { getStaticSupabase } from "@/lib/supabase/static";
import type { ContentIndex, IndexDestination, IndexPoi } from "./index-types";
import { CONTENT_INDEX_TAG, CONTENT_TAG } from "./tags";

/**
 * Route param helpers shared by the content pages.
 *
 * With `ensureStatic = 'navigation'`, generateStaticParams must return at
 * least one complete parameter set. Before any content is published (or
 * when Supabase is not configured, e.g. CI) there is none, so routes return
 * this placeholder, which renders the 404 page.
 */
export const PLACEHOLDER = "__placeholder__";

export function staticParams<T extends Record<string, string>>(params: T[], keys: Array<keyof T>): T[] {
  if (params.length > 0) return params;
  return [Object.fromEntries(keys.map((k) => [k, PLACEHOLDER])) as T];
}

export const findDestination = (index: ContentIndex, path: readonly string[]): IndexDestination | undefined =>
  index.destinations.find((d) => d.path.length === path.length && d.path.every((s, i) => s === path[i]));

export const findPlace = (index: ContentIndex, slug: string): IndexDestination | undefined =>
  index.destinations.find((d) => d.kind === "place" && d.slug === slug);

export const findAttraction = (index: ContentIndex, slug: string): IndexPoi | undefined =>
  index.pois.find((p) => p.kind === "attraction" && p.slug === slug);

export const findActivity = (index: ContentIndex, placeSlug: string, slug: string): IndexPoi | undefined =>
  index.pois.find((p) => p.kind === "activity" && p.placeSlug === placeSlug && p.slug === slug);

/** Ancestors of a destination, from the country down (excluding itself). */
export function ancestors(index: ContentIndex, dest: IndexDestination): IndexDestination[] {
  const byId = new Map(index.destinations.map((d) => [d.id, d]));
  const chain: IndexDestination[] = [];
  let parent = dest.parentId ? byId.get(dest.parentId) : undefined;
  while (parent) {
    chain.unshift(parent);
    parent = parent.parentId ? byId.get(parent.parentId) : undefined;
  }
  return chain;
}

/** Breadcrumb trail for a destination: Destinations > region > place (countries have no page). */
export function destinationCrumbs(index: ContentIndex, dest: IndexDestination) {
  return [
    { name: "Destinations", href: "/destinations" },
    ...[...ancestors(index, dest), dest].filter((d) => d.kind !== "country").map((d) => ({ name: d.name, href: d.url })),
  ];
}

const VALID_PATH = /^(\/[a-z0-9]+(-[a-z0-9]+)*)+$/;

/** Cached lookup in the redirects table (old slug -> new URL). */
async function lookupRedirect(path: string): Promise<string | null> {
  "use cache";
  cacheTag(CONTENT_TAG, CONTENT_INDEX_TAG);
  cacheLife("days");
  const supabase = getStaticSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("resolve_redirect", { p_path: path });
  if (error) throw new Error(`Redirect lookup failed for ${path}: ${error.message}`);
  const to = data?.[0]?.to_path;
  return to && to !== path ? to : null;
}

/**
 * A content URL that is not in the index: follow a recorded slug change with
 * a permanent redirect (308, treated like 301 by search engines), otherwise 404.
 */
export async function redirectOrNotFound(path: string): Promise<never> {
  if (VALID_PATH.test(path)) {
    const to = await lookupRedirect(path);
    if (to) permanentRedirect(to);
  }
  notFound();
}

/* ---- selections used by several pages ----------------------------------- */

/** Attractions and activities in a place, attractions first, then by name. */
export const poisOf = (index: ContentIndex, placeId: string): IndexPoi[] =>
  index.pois
    .filter((p) => p.destinationId === placeId)
    .sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label) : a.kind === "attraction" ? -1 : 1));

/** Child destinations (regions of a country, places of a region) in editor order. */
export const childrenOf = (index: ContentIndex, parentId: string): IndexDestination[] =>
  index.destinations
    .filter((d) => d.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));

/** Resolves destination ids to display names (unknown ids are dropped). */
export function placeNamer(index: ContentIndex): (ids: string[]) => string[] {
  const names = new Map(index.destinations.map((d) => [d.id, d.name]));
  return (ids) => ids.map((id) => names.get(id)).filter((n): n is string => Boolean(n));
}
