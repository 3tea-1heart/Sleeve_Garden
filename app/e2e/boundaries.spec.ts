import { test, expect } from "@playwright/test";
import { isRemote, mockRemoteCovers } from "./helpers";
test("shipping bundle includes credits, only public data and only cover hotlinks", async ({
  page,
  request,
}) => {
  const calls: string[] = [];
  await mockRemoteCovers(page);
  page.on("request", (r) => calls.push(r.url()));
  await page.goto("./");
  await page.locator("article").first().waitFor();
  const link = page.getByRole("link", { name: "署名与许可" });
  const notice = await request.get((await link.getAttribute("href"))!);
  expect(await notice.text()).toContain("Stanley Belton");
  expect(
    calls.every(
      (url) => url.startsWith("http://127.0.0.1:4189/") || isRemote(url),
    ),
  ).toBeTruthy();
  await expect(page.locator("article img").first()).toHaveAttribute(
    "loading",
    "lazy",
  );
  const size = page.getByLabel("封面大小");
  const grid = page.locator("article").first();
  const before = (await grid.boundingBox())!.width;
  await size.press("End");
  expect((await grid.boundingBox())!.width).toBeGreaterThan(before);
  await page.getByLabel("打乱顺序").click();
  await page.getByRole("button", { name: "随机发现" }).click();
  const url = await page.locator("dialog img").getAttribute("src");
  await page.getByRole("button", { name: "再发现一张" }).click();
  await expect(page.locator("dialog img")).not.toHaveAttribute("src", url!);
});
test("a malformed catalog gives an honest error and permits retry", async ({
  page,
}) => {
  await page.route("**/catalog.json", (r) =>
    r.fulfill({ json: { version: 999, mode: "public", releases: [] } }),
  );
  await page.goto("./");
  await expect(page.getByRole("alert")).toContainText("公共目录读取失败");
  await page.unroute("**/catalog.json");
  await page.getByText("重试").click();
  await expect(page.locator("article").first()).toBeVisible();
});
