import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { isRemote, mockRemoteCovers } from "./helpers";
const manifest = JSON.parse(
  readFileSync("../workspace/public/catalog.json", "utf8"),
);
const count = manifest.releases.length;
const pageSize = 80;
const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const open = async (page: Page) => {
  await mockRemoteCovers(page);
  await page.goto("./");
  await expect(page.locator("article")).toHaveCount(Math.min(pageSize, count));
};
const fits = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
test("nested build, every cover decodes, modes, search, filtering and random discovery", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    const url = r.url();
    if (r.status() >= 400) errors.push(url);
    else if (
      !isRemote(url) &&
      !new URL(url).pathname.startsWith(
        process.env.PAGES_BASE || "/Sleeve_Garden/",
      )
    )
      errors.push(url);
  });
  await open(page);
  await fits(page);
  const images = page.locator("article img");
  await expect(images).toHaveCount(Math.min(pageSize, count));
  for (const img of await images.all()) {
    await img.scrollIntoViewIfNeeded();
    await img.evaluate((el: HTMLImageElement) => el.decode());
  }
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await expect(btn(page, "回到顶部")).toBeVisible();
  await btn(page, "回到顶部").click({ force: true });
  await page.waitForFunction(() => window.scrollY <= 1);
  await btn(page, "深色模式").click();
  await page.reload();
  await expect(btn(page, "浅色模式")).toBeVisible();
  await btn(page, "隐藏文字").click();
  await expect(page.locator("article strong")).toHaveCount(0);
  await btn(page, "显示文字").click();
  await btn(page, "沉浸模式").click();
  await expect(page.locator("nav")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByLabel("搜索", { exact: true }).fill("wendel");
  await expect(page.locator("article")).toHaveCount(2);
  await btn(page, "筛选").click();
  await page.getByLabel("年代").selectOption("2020");
  await page.getByLabel("流派").selectOption("爵士");
  await btn(page, "查看 1 项").click();
  await btn(page, "随机发现").click();
  await expect(page.getByRole("heading", { name: "All One" })).toBeVisible();
  await fits(page);
  await btn(page, "关闭").click();
  await btn(page, "清除条件").click();
  await btn(page, "随机发现").click();
  const title = await page.locator("h2").innerText();
  const before = await page.locator("dialog img").getAttribute("src");
  await btn(page, "再发现一张").click();
  // "再发现一张" must swap to a different cover (local or remote hotlink).
  const after = await page.locator("dialog img").getAttribute("src");
  expect(after).toBeTruthy();
  expect(after).not.toBe(before);
  expect(title.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
test("independent editions, rating and notes persist after un-saving", async ({
  page,
}) => {
  await open(page);
  await page.getByLabel("搜索", { exact: true }).fill("anache");
  await page.locator("article img").first().click();
  await btn(page, "加入收藏").click();
  await expect(btn(page, "已收藏")).toBeVisible();
  await btn(page, "4 星").click();
  await page.getByLabel("标签", { exact: true }).fill("细雨，蓝色,细雨");
  await page.getByLabel("私人笔记").fill("纹理");
  await btn(page, "保存记录").click();
  await expect(page.getByText("已保存到本机")).toBeVisible();
  await btn(page, "2016 · GB").click();
  await expect(btn(page, "加入收藏")).toBeVisible();
  await expect(page.getByLabel("私人笔记")).toHaveValue("");
  await page.reload();
  await page.getByRole("button", { name: /我的收藏/ }).click();
  await expect(page.locator("article")).toHaveCount(1);
  await page.locator("article img").click();
  await expect(page.getByLabel("私人笔记")).toHaveValue("纹理");
  await expect(btn(page, "4 星")).toHaveAttribute("aria-pressed", "true");
  await btn(page, "已收藏").click();
  await expect(btn(page, "加入收藏")).toBeVisible();
  await btn(page, "关闭").click();
  await expect(page.locator("article")).toHaveCount(0);
  await btn(page, "返回全部封面").click();
  await btn(page, "筛选").click();
  await page.getByLabel("个人标签").selectOption("蓝色");
  await btn(page, "查看 1 项").click();
  await expect(page.locator("article")).toHaveCount(1);
});
test("favorite, image, backup download, invalid import and restore into a fresh browser context", async ({
  page,
  context,
  baseURL,
}) => {
  await open(page);
  await btn(page, "收藏 All One").click();
  await expect(btn(page, "取消收藏 All One")).toBeVisible();
  await btn(page, "导入与备份").click();
  await page
    .getByLabel("本地封面文件")
    .setInputFiles("../data/covers/all-one.jpg");
  await page.getByLabel("专辑名").fill("测试专用本地副本");
  await btn(page, "添加到画廊").click();
  await expect(page.locator("article")).toHaveCount(Math.min(pageSize, count + 1));
  await page.reload();
  await btn(page, "导入与备份").click();
  const d = page.waitForEvent("download");
  await btn(page, "导出备份").click();
  const path = await (await d).path();
  const data = JSON.parse(readFileSync(path, "utf8"));
  expect(data.entries[0].saved).toBe(true);
  expect(data.albums).toHaveLength(1);
  const other = await context
    .browser()!
    .newContext({ baseURL, viewport: page.viewportSize() });
  try {
    const second = await other.newPage();
    await open(second);
    await btn(second, "导入与备份").click();
    const input = second.getByLabel("导入备份");
    await input.setInputFiles({
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await expect(second.getByRole("alert")).toBeVisible();
    await input.setInputFiles({
      name: "good.json",
      mimeType: "application/json",
      buffer: readFileSync(path),
    });
    await btn(second, "确认合并").click();
    await expect(second.locator("article")).toHaveCount(
      Math.min(pageSize, count + 1),
    );
    await expect(btn(second, "取消收藏 All One")).toBeVisible();
    await btn(second, "查看 测试专用本地副本").click();
    await second
      .locator("dialog img")
      .evaluate((el: HTMLImageElement) => el.decode());
    await btn(second, "移除").click();
    await btn(second, "确认移除图片与笔记").click();
    await expect(second.locator("article")).toHaveCount(
      Math.min(pageSize, count),
    );
  } finally {
    await other.close();
  }
});
test("a missing image still has an accessible archive", async ({ page }) => {
  await page.route("**/covers/all-one.jpg", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await open(page);
  await expect(page.getByText("封面加载失败")).toBeVisible();
  await btn(page, "查看 All One").click();
  await expect(
    page.getByRole("dialog").getByText("封面加载失败"),
  ).toBeVisible();
  await btn(page, "加入收藏").click();
  await expect(btn(page, "已收藏")).toBeVisible();
});
