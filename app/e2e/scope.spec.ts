import { expect, test } from "@playwright/test";
import { mockRemoteCovers } from "./helpers";

test("local-only gallery, full search and scoped duels", async ({ page }) => {
  await mockRemoteCovers(page);
  await page.goto("./");
  await page.getByRole("button", { name: /^本地封面/ }).click();
  await page.getByLabel("搜索", { exact: true }).fill("フィッシュマンズ ORANGE");
  await expect(page.getByText("没有符合条件的封面")).toBeVisible();
  await page.getByRole("button", { name: /^全部目录/ }).click();
  await expect(page.locator("article img")).toHaveCount(1);
  await expect(page.locator("article img")).toHaveAttribute("src", /^https:\/\/coverartarchive.org\//);
  await page.getByRole("button", { name: "对决" }).click();
  await expect(page.getByText(/至少需要两张/)).toBeVisible();
  await page.getByLabel("搜索", { exact: true }).fill("postom");
  await expect(page.getByRole("button", {name: /选这张/})).toHaveCount(2);
  await page.getByRole("button", { name: "对决" }).click();
  for (const width of [320, 360, 390, 461, 832, 946]) {
    await page.setViewportSize({width, height: 810});
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});
