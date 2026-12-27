import { expect, test } from "@playwright/test";
import { mockRemoteCovers } from "./helpers";

test("reach a cover, review it, and keep the route as a private room", async ({page})=>{
  await mockRemoteCovers(page);
  await page.goto("./");
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  await button("色彩").click();
  await button("封面接力").click();
  const game=page.getByRole("dialog",{name:"封面接力"});
  await expect(game).toBeVisible();
  await expect(game.getByRole("button",{name:/^走向 /})).toHaveCount(4);
  expect(await game.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  const par=Number((await game.getByText(/^最短 \d+ 步$/).innerText()).match(/\d+/)![0]);
  expect(par).toBeGreaterThanOrEqual(1);
  expect(par).toBeLessThanOrEqual(6);
  const hint=async()=>{
    await button("提示一步").click();
    await game.getByRole("button",{name:/推荐这张$/}).click();
  };
  await hint();
  await button("退一步").click();
  await expect(button("退一步")).toBeDisabled();
  for (let i=0;i<par;i++) await hint();
  await expect(game.getByText("抵达 · 最短路线")).toBeVisible();
  await expect(game.getByLabel("已走路线").locator("button")).toHaveCount(par+1);
  await button("把这条路存为展厅").click();
  await expect(button("已存入私人展厅")).toBeDisabled();
  await game.getByRole("button",{name:/^查看终点档案 /}).click();
  await expect(page.locator("dialog[open]")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(game).toBeVisible();
  await game.getByRole("button",{name:"关闭"}).click();
  await page.reload();
  await button("展厅").click();
  await expect(page.getByRole("heading",{name:/^封面接力 · /}).first()).toBeVisible();
});
