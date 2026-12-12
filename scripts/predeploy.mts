/**
 * Runs before every `next build` (npm "prebuild"). On a production deploy
 * (VERCEL_ENV / CONTEXT / SITE_ENV = production) it refuses to build while
 * launch blockers remain: business details, the About story, unreviewed
 * legal pages (lib/trust/launch-check.ts). Everywhere else it only lists
 * them.
 *
 * Emergency override, e.g. to put a holding site live before the lawyer
 * has finished: ALLOW_LAUNCH_PLACEHOLDERS=1 (or true/yes). Production still
 * hides every placeholder, so the affected pages show gaps; don't leave it on.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { isProductionDeployEnv } from "../lib/security-headers";
import { launchCheck } from "../lib/trust/launch-check";

const root = path.resolve(import.meta.dirname, "..");
const { blockers, warnings } = launchCheck((file) => readFileSync(path.join(root, file), "utf8"));
const production = isProductionDeployEnv(process.env);
const override = ["1", "true", "yes"].includes((process.env.ALLOW_LAUNCH_PLACEHOLDERS ?? "").trim().toLowerCase());
const list = (items: string[]) => items.map((i) => `  - ${i}`).join("\n");

if (warnings.length) console.warn(`Launch check: ${warnings.length} thing(s) to review:\n${list(warnings)}\n`);

if (blockers.length === 0) {
  console.log("Launch check: no blockers.");
} else if (!production) {
  console.warn(`Launch check: ${blockers.length} blocker(s) for a production deploy (fine for development and previews):\n${list(blockers)}\n`);
} else if (override) {
  console.warn(
    [
      "",
      "!!! ALLOW_LAUNCH_PLACEHOLDERS=1: building production WITH launch blockers.",
      "!!! The legal pages may not have been reviewed and business details are missing.",
      list(blockers),
      "",
    ].join("\n"),
  );
} else {
  console.error(
    [
      `Launch check failed: ${blockers.length} blocker(s) must be fixed before a production deploy.`,
      list(blockers),
      "",
      "Fill these in (see CONTENT_TODO.md, section 1), then deploy again.",
      "To launch anyway with these gaps (a soft launch), set ALLOW_LAUNCH_PLACEHOLDERS=1 for the",
      "Production environment (Vercel: Settings → Environment Variables), then redeploy.",
    ].join("\n"),
  );
  process.exit(1);
}
