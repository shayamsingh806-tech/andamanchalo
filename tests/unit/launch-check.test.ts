import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TODO } from "@/lib/site";
import { launchCheck, trustPageFile } from "@/lib/trust/launch-check";
import { TRUST_PAGES } from "@/lib/trust/pages";

/*
 * The pre-deploy launch check (scripts/predeploy.mts). These tests run on
 * the placeholder data in lib/site.ts; once real details are filled in, the
 * "still has placeholders" expectations here should be relaxed with them.
 */

const critical = Object.values(TRUST_PAGES).filter((p) => p.critical);
const nonCritical = Object.values(TRUST_PAGES).filter((p) => !p.critical);

describe("launchCheck", () => {
  it("maps every trust page to its real source file", () => {
    for (const page of Object.values(TRUST_PAGES)) expect(existsSync(trustPageFile(page)), trustPageFile(page)).toBe(true);
  });

  it("blocks launch while business details are placeholders", () => {
    const { blockers } = launchCheck(() => "");
    expect(blockers).toContain("lib/site.ts → business.legalName is still a placeholder");
    expect(blockers).toContain("lib/site.ts → business.email is still a placeholder");
  });

  it("blocks on legal pages awaiting review, only warns on the others", () => {
    const { blockers } = launchCheck(() => "");
    for (const page of critical) {
      if (page.review) expect(blockers.some((b) => b.endsWith(page.review!))).toBe(true);
    }
    const nonCriticalFiles = nonCritical.map(trustPageFile);
    expect(blockers.some((b) => nonCriticalFiles.some((f) => b.startsWith(f)))).toBe(false);
  });

  it("counts TODO-VERIFY notes in page source, both template and literal forms", () => {
    const target = critical[0]!;
    const source = `<Fact>{\`\${TODO} refund window\`}</Fact> and "${TODO} notice period" and \${TODO}`;
    const { blockers } = launchCheck((file) => (file === trustPageFile(target) ? source : ""));
    expect(blockers).toContain(`${trustPageFile(target)} has 3 TODO-VERIFY notes to fill in`);
  });

  it("puts TODOs in non-critical pages under warnings", () => {
    const target = nonCritical[0]!;
    const { blockers, warnings } = launchCheck((file) => (file === trustPageFile(target) ? `\${TODO}` : ""));
    expect(warnings).toContain(`${trustPageFile(target)} has 1 TODO-VERIFY note to fill in`);
    expect(blockers.some((b) => b.startsWith(trustPageFile(target)))).toBe(false);
  });

  it("reports the real pages' placeholders", () => {
    const { blockers } = launchCheck((file) => readFileSync(file, "utf8"));
    expect(blockers.some((b) => b.includes("privacy-policy/page.tsx has"))).toBe(true);
  });
});
