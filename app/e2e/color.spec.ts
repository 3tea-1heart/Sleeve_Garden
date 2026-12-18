import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { mockRemoteCovers } from "./helpers";

const manifest = JSON.parse(
  readFileSync("../workspace/public/catalog.json", "utf8"),
);
const total = manifest.releases.length;
const count = (manifest.features ?? []).length;
const features = new Map<string, { avg: { h: number; s: number; v: number } }>(
  (manifest.features ?? []).map((f: any) => [f.artworkId, f]),
);
const artOf = new Map<string, string>(
  manifest.releases
    .filter((r: any) => r.usage)
    .map((r: any) => [
      r.usage.artwork.src.split("/").pop() as string,
      r.usage.artwork.id as string,
    ]),
);
const base = (src: string) => src.split("/").pop()!;
const hueOf = (src: string) => features.get(artOf.get(base(src))!)?.avg.h ?? 1;
const hueDist = (a: number, b: number) => {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
};
const dist = (f: { avg: { h: number; s: number; v: number } }, h: number, s: number, v: number) =>
  Math.sqrt(hueDist(f.avg.h, h) ** 2 + (f.avg.s - s) ** 2 + (f.avg.v - v) ** 2);
const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const strip = (page: Page) => page.getByLabel("色相渐变条");
const open = async (page: Page) => {
  await mockRemoteCovers(page);
  await page.goto("./");
  await expect(page.locator("article")).toHaveCount(Math.min(80, total));
};
const srcs = async (page: Page) =>
  page.locator("article img").evaluateAll((imgs) =>
    imgs.map((img) => (img as HTMLImageElement).getAttribute("src")),
  );
const fits = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
test("color explorer finds covers by color and sorts a hue gradient", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page);
  await btn(page, "色彩").click();
  await expect(strip(page)).toBeVisible();
  await expect(strip(page).locator("button")).toHaveCount(count);
  await fits(page);
  // The strip follows the average hue of each shipped feature.
  const ordered = await strip(page)
    .locator("img")
    .evaluateAll((imgs) =>
      imgs.map((img) => (img as HTMLImageElement).getAttribute("src")!),
    );
  const byHue = [...ordered].sort((a, b) => hueOf(a) - hueOf(b));
  expect(ordered).toEqual(byHue);
  // Picking red reorders the grid by HSV distance to red.
  const byRed = [...ordered]
    .map((src) => {
      const f = features.get(artOf.get(base(src))!);
      return { src, d: f ? dist(f, 0, 1, 1) : Infinity };
    })
    .sort((a, b) => a.d - b.d)
    .map((x) => x.src);
  await page.getByLabel("目标颜色").fill("#ff0000");
  await expect(page.getByText("按色彩距离排序")).toBeVisible();
  const ranked = await srcs(page);
  expect(ranked[0]).toBe(byRed[0]);
  expect(ranked).toEqual(byRed.slice(0, ranked.length));
  // Clearing the color restores the hue gradient.
  await btn(page, "清除颜色").click();
  await expect(page.getByText("按色相渐变排序")).toBeVisible();
  expect(await srcs(page)).toEqual(byHue.slice(0, 80));
  if (count > 80) {
    await btn(page, "下一页").click();
    expect(await srcs(page)).toEqual(byHue.slice(80, 160));
    await btn(page, "上一页").click();
  }
  // A strip cover opens the archive with the feature readout.
  await strip(page).locator("button").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText(/色彩 · hsv-v1/)).toBeVisible();
  await expect(
    page.getByText(/色相 \d+° · 饱和度 \d+% · 明度 \d+%/),
  ).toBeVisible();
  await btn(page, "关闭").click();
  // Search still applies inside the color view.
  await page.getByLabel("搜索", { exact: true }).fill("anache");
  await expect(page.locator("article")).toHaveCount(2);
  await expect(strip(page).locator("button")).toHaveCount(2);
  await fits(page);
  expect(errors).toEqual([]);
});
