import { expect, test } from "@playwright/test";

test("home categories, saving in place and mobile catalog filters", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("开发者福利雷达");
  await expect(page.locator(".hero-art")).toHaveJSProperty("complete", true);
  const nav = page.getByRole("navigation", { name: "福利分类" });
  await nav.getByRole("link", { name: "学生专享" }).click();
  await expect(page).toHaveURL(/category=students/);
  const card = page.locator(".perk-card", { hasText: "Review ready fixture" });
  await card.getByRole("button", { name: "收藏 Review ready fixture", exact: true }).click();
  await expect(card.getByRole("button")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/category=students/);
  await page.reload();
  await card.getByRole("button", { name: "取消收藏 Review ready fixture" }).click();
  await expect(card.getByRole("button")).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("combobox", { name: "搜索福利" }).fill("fixture");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await expect(page).toHaveURL(/perks\?q=fixture/);
  await expect(page.locator(".filter-options")).toBeHidden();
  await page.locator(".filter-toggle").click();
  await page.getByRole("combobox", { name: "人群", exact: true }).selectOption("student");
  await page.getByRole("button", { name: "应用筛选" }).click();
  await expect(page).toHaveURL(/aud=student/);
  await expect(card).toBeVisible();
});

test("desktop catalog keeps common filters visible and submits collapsed advanced filters", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/perks?q=review+ready");
  const options = page.locator(".filter-panel");
  await expect(options.getByRole("combobox", { name: "类型", exact: true })).toBeVisible();
  await options.getByRole("combobox", { name: "人群", exact: true }).selectOption("student");
  await options.getByRole("combobox", { name: "排序", exact: true }).selectOption("value");
  const status = options.locator('select[name="status"]');
  await expect(status).toBeHidden();
  await options.locator("summary").click();
  await status.selectOption("active");
  await options.locator("summary").click();
  await expect(status).toBeHidden();
  await options.getByRole("button", { name: "应用筛选" }).click();
  await expect(page).toHaveURL(({ searchParams }) =>
    searchParams.get("aud") === "student" && searchParams.get("status") === "active" && searchParams.get("sort") === "value");
  await expect(page.locator(".perk-card")).toHaveCount(1);
  await expect(page.locator(".card-link")).toHaveText("Review ready fixture");
  await options.locator("summary").click();
  await expect(status).toHaveValue("active");
});

test("search suggestions support keyboard navigation and direct access to the claim guide", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "搜索福利" });
  await expect(search).toHaveAttribute("aria-keyshortcuts", /Control\+k/);
  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await search.fill("review ready");
  const result = page.getByRole("option", { name: /Review ready fixture/ });
  await expect(result).toBeVisible();
  await search.press("Escape");
  await expect(result).toBeHidden();
  await expect(search).toHaveValue("review ready");
  await search.press("ArrowDown");
  await expect(result).toHaveAttribute("aria-selected", "true");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/p\/e2e-review-ready$/);
  await expect(page.getByRole("heading", { name: "申请资格" })).toBeVisible();
  await expect(page.getByRole("link", { name: /前往官方申请/ })).toHaveAttribute("href", /^https:\/\/fixtures\.invalid\//);
  await expect(page.locator(".claim-guide")).toBeVisible();
  await expect(page.locator(".feedback-form")).toBeHidden();
  await page.getByText("反馈领取情况").click();
  await expect(page.locator(".feedback-form")).toBeVisible();
});

test("quick tags preserve filters, count matching items and reset pagination", async ({ page }) => {
  await page.goto("/perks?q=review+ready&aud=student&sort=value&page=2");
  const student = page.locator(".tag-quick").getByRole("link", { name: /学生/ });
  await expect(student.locator("small")).toHaveText("1");
  await student.click();
  await expect(page).toHaveURL(/perks\?q=review\+ready&aud=student&tag=student&sort=value$/);
  await expect(page.locator(".perk-card")).toHaveCount(1);
  await student.click();
  await expect(page).toHaveURL(/perks\?q=review\+ready&aud=student&sort=value$/);
  await page.getByRole("navigation", { name: "已选筛选条件" }).getByRole("link", { name: /学生/ }).click();
  await expect(page).toHaveURL(/perks\?q=review\+ready&sort=value$/);
});

test("mobile filters and plain search work without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 375, height: 800 },
    baseURL: "http://127.0.0.1:4175" });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("combobox", { name: "搜索福利" }).fill("fixture");
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    await page.locator(".filter-toggle summary").click();
    await page.getByRole("combobox", { name: "人群", exact: true }).selectOption("student");
    await page.getByRole("button", { name: "应用筛选" }).click();
    await expect(page).toHaveURL(/aud=student/);
    await expect(page.locator(".perk-card").first()).toBeVisible();
  } finally {
    await context.close();
  }
});
