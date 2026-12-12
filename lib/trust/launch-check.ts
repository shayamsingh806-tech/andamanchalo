import { aboutUs, business, isTodo, TODO } from "@/lib/site";
import { TRUST_PAGES, type TrustPageInfo } from "./pages";

/*
 * What still has to be filled in before the site can go live (plan:
 * "a pre-deploy check blocks a production build while critical
 * placeholders remain"). Pure, so it is unit-tested; scripts/predeploy.mts
 * runs it before `next build` on production deploys.
 *
 * Blockers: business details, the About page story, legal pages that still
 * need a lawyer's review, and TODO-VERIFY notes left in a legal page's text.
 * Warnings: pages the owners should check, the office map, the team photo.
 */

export interface LaunchCheck {
  blockers: string[];
  warnings: string[];
}

/** The source file of a trust page, e.g. app/(site)/privacy-policy/page.tsx. */
export const trustPageFile = (page: Pick<TrustPageInfo, "path">) => `app/(site)${page.path}/page.tsx`;

/** A TODO-VERIFY written into page source: `${TODO} …` or the literal text. */
const TODO_IN_SOURCE = new RegExp(String.raw`\$\{TODO\}|${TODO}`, "g");

/** The business details the check reads (lib/site.ts by default; tests pass their own). */
export interface LaunchData {
  business: Record<string, unknown> & { officeCoordinates: unknown };
  aboutUs: Record<string, string | null>;
}

export function launchCheck(
  readSource: (file: string) => string,
  { business: biz, aboutUs: about }: LaunchData = { business, aboutUs },
): LaunchCheck {
  const blockers: string[] = [];
  const warnings: string[] = [];

  // null means "doesn't apply / not shown" (e.g. no GSTIN), so only strings are checked.
  for (const [key, value] of Object.entries(biz)) {
    if (typeof value === "string" && isTodo(value)) blockers.push(`lib/site.ts → business.${key} is still a placeholder`);
  }
  if (!biz.officeCoordinates) warnings.push("lib/site.ts → business.officeCoordinates is not set: the contact page shows no map");

  for (const [key, value] of Object.entries(about)) {
    // null: the founders chose not to show it (the About page hides it).
    if (value === null || !isTodo(value)) continue;
    if (key === "teamPhoto") warnings.push("lib/site.ts → aboutUs.teamPhoto: no team photo yet");
    else blockers.push(`lib/site.ts → aboutUs.${key} is still a placeholder (the About page story)`);
  }

  for (const [key, page] of Object.entries(TRUST_PAGES) as [string, TrustPageInfo][]) {
    const list = page.critical ? blockers : warnings;
    if (page.review) list.push(`lib/trust/pages.ts → TRUST_PAGES.${key}.review: ${page.review}`);
    const file = trustPageFile(page);
    const todos = readSource(file).match(TODO_IN_SOURCE)?.length ?? 0;
    if (todos) list.push(`${file} has ${todos} TODO-VERIFY note${todos === 1 ? "" : "s"} to fill in`);
  }

  return { blockers, warnings };
}
