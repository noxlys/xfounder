import { expect, test } from "@playwright/test";

test("vendor search, initial and return links retain the selected entry", async ({ page }) => {
  await page.goto("/vendors");
  await page.getByRole("searchbox", { name: "搜索厂商" }).fill("Review ready");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  const index = page.getByRole("navigation", { name: "按首字母筛选" });
  await index.getByRole("link", { name: "F", exact: true }).click();
  await expect(page).toHaveURL("/vendors?q=Review+ready&initial=F");
  await page.locator(".vendor-directory-item").click();
  await expect(page.getByRole("heading", { name: "Fixture vendor", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Review ready fixture", exact: true }).click();
  await page.getByRole("link", { name: "返回厂商福利" }).click();
  await expect(page.locator("#benefit-e2e-review-ready")).toBeFocused();
  await page.getByRole("link", { name: "返回厂商目录" }).click();
  await expect(page).toHaveURL("/vendors?q=Review+ready&initial=F#vendor-fixture-vendor");
  await expect(page.locator("#vendor-fixture-vendor")).toBeFocused();
  await page.goto("/vendors?q=nothing-1234");
  await expect(page.getByText("没有找到匹配的厂商。")).toBeVisible();
  await page.getByRole("link", { name: "清除筛选" }).click();
  await expect(page.locator("#vendor-fixture-vendor")).toBeVisible();
});

test("published collections retain their order and only count visible items", async ({ page }) => {
  await page.goto("/collections");
  await expect(page.getByText("Draft picks")).toHaveCount(0);
  const tile = page.locator("#collection-fixture-picks");
  await expect(tile).toContainText("2 项福利");
  await tile.click();
  await expect(page.locator(".card-link")).toHaveText(["Review ready fixture", "中文原文回退测试"]);
  await page.locator(".card-link").first().click();
  await page.getByRole("link", { name: "返回合集" }).click();
  await expect(page.locator("#benefit-e2e-review-ready")).toBeFocused();
  await page.getByRole("link", { name: "返回福利合集" }).click();
  await expect(tile).toBeFocused();
  expect((await page.goto("/collections/unpublished-picks"))?.status()).toBe(404);
});

test("topic counts match the catalog and work without JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto("/collections");
    const tile = page.locator("#topic-students");
    const count = Number.parseInt(await tile.locator("strong").innerText(), 10);
    expect(count).toBeGreaterThan(0);
    await tile.click();
    await expect(page.locator(".perk-card")).toHaveCount(count);
    await page.getByRole("link", { name: "Review ready fixture", exact: true }).click();
    await page.getByRole("link", { name: "返回专题" }).click();
    await expect(page).toHaveURL("/collections?topic=students#benefit-e2e-review-ready");
    await page.getByRole("link", { name: "在福利库筛选" }).click();
    await expect(page).toHaveURL("/perks?aud=student");
  } finally {
    await context.close();
  }
});

test("Chinese vendor, collection and benefit slugs resolve on navigation and reload", async ({ page }) => {
  await page.goto("/vendors");
  await page.getByRole("navigation", { name: "按首字母筛选" }).getByRole("link", { name: "中文" }).click();
  await expect(page).toHaveURL("/vendors?initial=cn");
  await page.locator("#vendor-示例云").click();
  await expect(page.locator("h1")).toHaveText("示例云");
  await page.locator(".card-link").click();
  await expect(page.locator("h1")).toHaveText("中文福利");
  expect((await page.reload())?.status()).toBe(200);
  await page.getByRole("link", { name: "返回厂商福利" }).click();
  await expect(page.locator("#benefit-中文福利")).toBeFocused();
  await page.getByRole("link", { name: "返回厂商目录" }).click();
  await expect(page.locator("#vendor-示例云")).toBeFocused();
  await page.goto("/collections");
  await page.locator("#collection-中文合集").click();
  await expect(page.locator("h1")).toHaveText("中文合集");
  await page.locator(".card-link").click();
  await page.getByRole("link", { name: "返回合集" }).click();
  await expect(page.locator("#benefit-中文福利")).toBeFocused();
});
