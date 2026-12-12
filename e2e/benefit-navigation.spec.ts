import { expect, test } from "@playwright/test";

test("list mode and filters survive a detail visit and a bookmark change", async ({ page }) => {
  await page.goto("/perks?q=fixture&aud=student&sort=value");
  await page.getByRole("link", { name: "紧凑列表" }).click();
  const listing = "/perks?q=fixture&aud=student&sort=value&view=list";
  await expect(page).toHaveURL(listing);
  const slug = "e2e-review-ready";
  const card = page.locator(`.compact-catalog #benefit-${slug}`);
  await card.getByRole("link", { name: "Review ready fixture" }).click();
  await page.getByRole("button", { name: "收藏福利", exact: true }).click();
  await expect(page.getByRole("button", { name: "标记已领取" })).toBeVisible();
  await page.getByRole("link", { name: "返回福利库" }).click();
  await expect(page).toHaveURL(listing + "#benefit-" + slug);
  await expect(card).toBeInViewport();
  await expect(card).toBeFocused();
  await expect(card.getByRole("button")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "卡片视图" }).click();
  await expect(page).toHaveURL("/perks?q=fixture&aud=student&sort=value");
});

test("home category and saved tabs return to the selected benefit", async ({ page }) => {
  await page.goto("/?category=students");
  await page.getByRole("link", { name: "Review ready fixture", exact: true }).click();
  await page.getByRole("button", { name: "收藏福利", exact: true }).click();
  await page.getByRole("button", { name: "标记已领取" }).click();
  await expect(page.getByRole("button", { name: "取消已领取" })).toBeVisible();
  await page.getByRole("link", { name: "返回首页" }).click();
  await expect(page).toHaveURL("/?category=students#benefit-e2e-review-ready");
  await expect(page.locator("#benefit-e2e-review-ready")).toBeInViewport();
  await page.getByRole("link", { name: "我的收藏" }).click();
  const tabs = page.getByRole("navigation", { name: "领取状态" });
  await tabs.getByRole("link", { name: /已领取/ }).click();
  await expect(tabs.getByRole("link", { name: /已领取/ })).toHaveAttribute("aria-current", "page");
  await page.locator(".saved-benefit h2 a").click();
  await page.getByRole("link", { name: "返回我的收藏" }).click();
  await expect(page).toHaveURL("/me?tab=claimed#benefit-e2e-review-ready");
  await page.getByRole("button", { name: "取消已领取" }).click();
  await expect(page.getByText("还没有标记已领取的福利。")).toBeVisible();
  await tabs.getByRole("link", { name: /未领取/ }).click();
  await expect(tabs.getByRole("link", { name: /未领取/ })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".saved-benefit")).toHaveCount(1);
  await page.getByRole("button", { name: "取消收藏 Review ready fixture" }).click();
  await expect(page.getByText("还没有收藏的福利。")).toBeVisible();
});
