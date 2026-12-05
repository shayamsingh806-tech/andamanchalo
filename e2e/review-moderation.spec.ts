import { expect, test, type APIRequestContext } from "@playwright/test";
import { canCreateAccounts, createAccount, deleteAccount, NO_ACCOUNTS, signIn, type TestAccount } from "./support/accounts";

/*
 * Spec Phase 8 flow 2: submit review → moderate → visible.
 *
 * A traveller reviews a published attraction, a moderator approves it in the
 * admin queue, and a signed-out visitor then sees it on the attraction page.
 * Both accounts are throwaway; deleting them removes the review too.
 */

/** The first attraction page listed in the sitemaps. */
async function anAttractionPath(request: APIRequestContext): Promise<string> {
  const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  const index = await (await request.get("/sitemap.xml")).text();
  for (const file of locs(index)) {
    const page = locs(await (await request.get(file)).text()).find((p) => p.startsWith("/attractions/"));
    if (page) return page;
  }
  throw new Error("No attraction pages in the sitemaps. Seed and publish content first (README → Set up Supabase).");
}

test.describe("reviews", () => {
  test.skip(!canCreateAccounts, NO_ACCOUNTS);

  let traveller: TestAccount | null = null;
  let moderator: TestAccount | null = null;
  test.beforeAll(async () => {
    [traveller, moderator] = await Promise.all([createAccount("reviewer"), createAccount("moderator", "moderator")]);
  });
  test.afterAll(async () => {
    await Promise.all([deleteAccount(traveller), deleteAccount(moderator)]);
  });

  test("submit review → moderate → visible", async ({ browser, request }) => {
    const placePath = await anAttractionPath(request);
    const reviewTitle = `E2E check ${Date.now().toString(36)}`;
    const reviewBody =
      "We went early in the morning and had the place mostly to ourselves. The path is easy, there is shade near the " +
      "entrance and the staff were helpful. Carry water and cash, and keep an hour or two for it.";

    // 1. The traveller writes a review from the attraction page.
    const travellerContext = await browser.newContext();
    const moderatorContext = await browser.newContext();
    const visitorContext = await browser.newContext();
    try {
      const page = await travellerContext.newPage();
      await page.goto(placePath);
      const writeHref = await page.getByRole("link", { name: "Write a review" }).first().getAttribute("href");
      expect(writeHref).toMatch(/^\/reviews\/write\?poi=/);

      // Not signed in: the write page asks you to log in first.
      await page.goto(writeHref!);
      await expect(page).toHaveURL(/\/login\?next=/);
      await signIn(page, traveller!, writeHref!);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Review /);

      await page.getByRole("group", { name: /^How would you rate / }).getByRole("radio", { name: /^5 stars/ }).check({ force: true });
      const lastMonth = new Date(Date.now() - 31 * 86_400_000);
      await page.getByRole("combobox", { name: "Year" }).selectOption(String(lastMonth.getFullYear()));
      await page.getByRole("combobox", { name: "Month" }).selectOption(String(lastMonth.getMonth() + 1));
      await page.getByRole("combobox", { name: "Who did you travel with?" }).selectOption({ index: 1 });
      await page.getByRole("textbox", { name: "Title" }).fill(reviewTitle);
      await page.getByRole("textbox", { name: "Your review" }).fill(reviewBody);
      await page.getByRole("button", { name: "Post review" }).click();
      await expect(page.getByText("Thank you! Your review is with our moderators.")).toBeVisible();

      // Pending reviews aren't public.
      const visitor = await visitorContext.newPage();
      await visitor.goto(placePath);
      await expect(visitor.getByText(reviewTitle)).toHaveCount(0);

      // 2. A moderator approves it from the queue.
      const mod = await moderatorContext.newPage();
      await signIn(mod, moderator!, "/admin/moderation?tab=reviews&status=pending");
      const approve = mod.getByRole("button", { name: "Approve" });
      const item = mod.getByRole("listitem").filter({ hasText: reviewTitle }).filter({ has: approve });
      await expect(item).toBeVisible();
      await item.getByRole("button", { name: "Approve" }).click();
      await expect(mod.getByText(reviewTitle)).toHaveCount(0); // it leaves the pending queue

      // 3. It's on the attraction page for everyone.
      await expect(async () => {
        await visitor.goto(placePath);
        await expect(visitor.getByText(reviewTitle)).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });

      // And the author sees it as published under My reviews.
      await page.goto("/account/reviews");
      await expect(page.getByRole("listitem").filter({ hasText: reviewTitle }).getByText("Published", { exact: true })).toBeVisible();
    } finally {
      await Promise.all([travellerContext.close(), moderatorContext.close(), visitorContext.close()]);
    }
  });
});
