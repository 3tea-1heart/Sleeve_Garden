import { expect, test } from "@playwright/test";
import { mockRemoteCovers } from "./helpers";

test("cover duel picks, ranks, skips and undoes", async ({ page }) => {
  await mockRemoteCovers(page);
  await page.goto("./");
  await expect(page.locator("article").first()).toBeVisible();
  await page.getByRole("button", { name: /对决/ }).click();
  await expect(
    page.getByRole("heading", { name: /封面对决/ }),
  ).toBeVisible();
  await expect(page.getByText(/0 次判断已记录/)).toBeVisible();
  const cards = page.getByRole("button", { name: /选这张/ });
  await expect(cards).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  // pick the left card, then skip the next pair
  await cards.first().click();
  await expect(page.getByText(/1 次判断已记录/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /个人封面排行榜/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "跳过" }).click();
  await expect(page.getByText(/2 次判断已记录/)).toBeVisible();
  await page.getByRole("button", { name: "撤销" }).click();
  await expect(page.getByText(/1 次判断已记录/)).toBeVisible();
  // a leaderboard row opens the archive dialog
  await page.locator("ol li button").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
