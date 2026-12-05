/**
 * Redirect matching, shared by the site (lib/data/redirects.ts) and the
 * admin redirect manager. Same rules as the resolve_redirect() SQL function:
 * an exact match wins, then the longest prefix rule ("/old" also catches
 * "/old/anything", keeping the rest of the path).
 */

export interface RedirectRule {
  from: string;
  to: string;
  status: 301 | 302 | 308;
  prefix: boolean;
}

export interface RedirectHit {
  to: string;
  /** False when any hop is a temporary (302) redirect. */
  permanent: boolean;
  hops: number;
}

function matchOne(path: string, rules: readonly RedirectRule[]): RedirectRule | null {
  let best: RedirectRule | null = null;
  for (const r of rules) {
    const exact = r.from === path;
    if (!exact && !(r.prefix && path.startsWith(`${r.from}/`))) continue;
    if (!best) best = r;
    else if (exact && best.from !== path) best = r;
    else if ((best.from === path) === exact && r.from.length > best.from.length) best = r;
  }
  return best;
}

const target = (path: string, r: RedirectRule) => (r.prefix && r.from !== path ? `${r.to}${path.slice(r.from.length)}` : r.to);

/**
 * Where `path` ends up, following chains (A -> B -> C becomes one redirect
 * to C). Null when nothing matches or the rules loop.
 */
export function resolveRedirect(path: string, rules: readonly RedirectRule[], maxHops = 10): RedirectHit | null {
  const seen = new Set([path]);
  let current = path;
  let permanent = true;
  let hops = 0;
  for (;;) {
    const rule = matchOne(current, rules);
    if (!rule) break;
    const next = target(current, rule);
    if (seen.has(next) || hops >= maxHops) return null;
    seen.add(next);
    permanent &&= rule.status !== 302;
    current = next;
    hops += 1;
  }
  return hops ? { to: current, permanent, hops } : null;
}
