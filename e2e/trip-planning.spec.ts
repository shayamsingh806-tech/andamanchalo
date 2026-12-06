import { expect, test, type Page } from "@playwright/test";
import { canCreateAccounts, createAccount, deleteAccount, NO_ACCOUNTS, signIn, type TestAccount } from "./support/accounts";

/*
 * Spec Phase 8 flow 1: search → build itinerary → save → share.
 *
 * The test server uses the mock AI provider, so the answer card and the plan
 * are built only from the guide's own data (no paid calls) but go through
 * the same streaming, validation and repair code as real AI output.
 */

const QUERY = "quiet beaches on Havelock";

/** From the home page search box to an open plan in the itinerary builder. */
async function searchAndPlan(page: Page) {
  await page.goto("/");
  const box = page.getByRole("search", { name: "Search the guide" }).getByRole("combobox");
  await box.fill(QUERY);
  await box.press("Enter");

  await expect(page).toHaveURL(/\/search\?q=/);
  await expect(page.getByRole("heading", { level: 1, name: "Search" })).toBeVisible();
  // The grounded answer streams in next to the results.
  const answer = page.getByRole("region", { name: "Quick answer" });
  await expect(answer).toBeVisible();
  await expect(answer).toHaveAttribute("aria-busy", "false", { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: `Results for “${QUERY}”` })).toBeAttached();

  await page.getByRole("link", { name: "Turn this into an itinerary" }).click();
  await expect(page).toHaveURL(/\/itinerary-builder/);
  await expect(page.getByText(`Starting from your search: “${QUERY}”`)).toBeVisible();

  // Walk the wizard with the defaults the search filled in; pick a place if
  // the search didn't.
  const planIt = page.getByRole("button", { name: "Plan it for me" });
  for (let step = 0; step < 8 && !(await planIt.isVisible()); step++) {
    await page.getByRole("button", { name: "Next" }).click();
    if (await page.getByText("Pick at least one place.").isVisible()) {
      await page.getByRole("group", { name: "Places" }).getByRole("checkbox").first().click();
      await page.getByRole("button", { name: "Next" }).click();
    }
  }
  await planIt.click();

  // Day-by-day plan in the editor.
  await expect(page.getByRole("button", { name: "Save trip" })).toBeVisible({ timeout: 60_000 });
  // The plan's name sits next to its Rename button. (Cache Components keeps
  // earlier pages hidden in the DOM, so a bare "main h2" could match those.)
  const title = (await page.getByRole("button", { name: "Rename" }).locator("xpath=preceding-sibling::h2").textContent())?.trim();
  expect(title, "the plan has a title").toBeTruthy();
  return title!;
}

test("signed out: search, plan a trip and get asked to log in to save it", async ({ page }) => {
  await searchAndPlan(page);
  await page.getByRole("button", { name: "Save trip" }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(decodeURIComponent(new URL(page.url()).searchParams.get("next") ?? "")).toBe("/itinerary-builder?save=1");
});

test.describe("signed in", () => {
  test.skip(!canCreateAccounts, NO_ACCOUNTS);

  let traveller: TestAccount | null = null;
  test.beforeAll(async () => {
    traveller = await createAccount("planner");
  });
  test.afterAll(async () => {
    await deleteAccount(traveller);
  });

  test("search → build itinerary → save → share", async ({ page, browser, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const title = await searchAndPlan(page);

    // Saving while signed out sends you to log in; signing in brings you back
    // to the builder, which saves the plan you left there.
    await page.getByRole("button", { name: "Save trip" }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    const next = new URL(page.url()).searchParams.get("next")!;
    await signIn(page, traveller!, next);
    await expect(page.getByText("Saved to My Trips.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Saved" })).toBeDisabled();

    // It's in My Trips.
    await page.goto("/account/trips");
    await expect(page.getByRole("main").getByText(title)).toBeVisible();

    // Share it, then open the link as someone who isn't signed in.
    await page.goto("/itinerary-builder");
    await page.getByRole("button", { name: "Share" }).click();
    await page.getByRole("menuitem", { name: "Create a share link" }).click();
    await expect(page.getByText("Link copied. Anyone with the link can view this trip.")).toBeVisible();
    const shareUrl = await page.evaluate(() => navigator.clipboard.readText());
    expect(shareUrl).toMatch(/\/trip\/[A-Za-z0-9_-]+$/);

    const visitor = await browser.newContext();
    try {
      const shared = await visitor.newPage();
      const res = await shared.goto(shareUrl);
      expect(res?.status()).toBe(200);
      await expect(shared.getByRole("heading", { level: 1 })).toHaveText(title);
      await expect(shared.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

      // Turning sharing off kills the link straight away. The page isn't
      // cached (so this takes effect at once), which means the lookup runs
      // after Next.js has started streaming: the not-found page arrives with
      // HTTP 200 plus noindex, as Cache Components documents for
      // request-time notFound().
      await page.getByRole("button", { name: "Share" }).click();
      await page.getByRole("menuitem", { name: "Stop sharing" }).click();
      await expect(page.getByText("Sharing turned off. The old link no longer works.")).toBeVisible();
      await shared.goto(shareUrl);
      await expect(shared.getByRole("heading", { level: 1 })).toHaveText("We couldn't find that page");
      await expect(shared.getByText(title)).toHaveCount(0);
      await expect(shared.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    } finally {
      await visitor.close();
    }
  });
});
