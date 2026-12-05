import { expect, test } from "@playwright/test";

/*
 * Every key page loads without console errors or Content-Security-Policy
 * violations. A blocked script or style usually means a feature quietly
 * broke (and costs Lighthouse Best Practices points), so this catches it
 * when a dependency or a header changes.
 */

const PAGES = ["/", "/destinations", "/itineraries", "/guides", "/search?q=beach", "/itinerary-builder", "/login", "/this-page-does-not-exist"];

for (const path of PAGES) {
  test(`no console errors or CSP violations on ${path}`, async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") problems.push(`console: ${msg.text()}`);
    });
    page.on("pageerror", (error) => problems.push(`uncaught: ${error.message}`));

    // Chrome reports CSP blocks (including caught ones, like an eval probe)
    // as DevTools issues rather than console errors.
    const cdp = await page.context().newCDPSession(page);
    cdp.on("Audits.issueAdded", ({ issue }) => {
      if (issue.code === "ContentSecurityPolicyIssue") {
        const d = issue.details.contentSecurityPolicyIssueDetails;
        problems.push(`CSP ${d?.violatedDirective} (${d?.contentSecurityPolicyViolationType}) at ${d?.sourceCodeLocation?.url ?? d?.blockedURL ?? "?"}`);
      }
    });
    await cdp.send("Audits.enable");

    const res = await page.goto(path, { waitUntil: "networkidle" });
    expect(res?.status()).toBe(path === "/this-page-does-not-exist" ? 404 : 200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // The 404 response itself is logged as a console error by Chrome.
    const real = problems.filter((p) => !(path === "/this-page-does-not-exist" && p.includes("404")));
    expect(real, real.join("\n")).toEqual([]);
  });
}
