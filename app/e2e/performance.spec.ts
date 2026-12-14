import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

// Never write synthetic data into workspace, data or dist.
test.skip(
  ({ browserName }) =>
    browserName !== "chromium" || process.env.SG_PERF !== "1",
  "Opt-in synthetic benchmark",
);
for (const n of [100, 1000, 10000]) {
  test("synthetic collection " + n, async ({ page }) => {
    test.setTimeout(60000);
    const sample = JSON.parse(
      readFileSync("../workspace/public/catalog.json", "utf8"),
    ).releases[0];
    const releases = Array.from({ length: n }, (_, i) => ({
      ...sample,
      id: "synthetic-" + i,
      title: "SYNTHETIC " + i,
      mbid: null,
      artists: [{ id: "synthetic", name: "SYNTHETIC TEST", mbid: null }],
      date: null,
      genre: null,
      group: {
        ...sample.group,
        id: "synthetic-group-" + i,
        mbid: null,
        title: "SYNTHETIC " + i,
      },
      usage: { ...sample.usage, id: "synthetic-front-" + i },
    }));
    await page.route("**/catalog.json", (route) =>
      route.fulfill({ json: { version: 1, mode: "public", releases } }),
    );
    const start = performance.now();
    await page.goto("./");
    await page.locator("article").first().waitFor();
    const ready = performance.now();
    const nodes = await page.locator("article").count();
    await page.getByLabel("搜索", { exact: true }).fill("SYNTHETIC " + (n - 1));
    await expect(page.locator("article")).toHaveCount(1);
    const filtered = performance.now();
    console.log(
      "Synthetic",
      JSON.stringify({
        n,
        nodes,
        loadMs: Math.round(ready - start),
        queryMs: Math.round(filtered - ready),
      }),
    );
    await page.getByLabel("清空搜索").click();
    await page.getByRole("button", { name: "下一页" }).click();
    await expect(page.locator("article").first().locator("strong")).toHaveText(
      "SYNTHETIC 80",
    );
    expect(nodes).toBeLessThanOrEqual(80);
  });
}
