import { expect, test } from "@playwright/test";

test("language preference persists across navigation and reload with English forms and original-content fallback", async ({ page }) => {
  await page.goto("/perks");
  await page.getByRole("button", { name: "Switch to English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Benefits | xFounder");
  await expect(page.getByRole("heading", { name: "Benefits", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Translated E2E fixture benefit", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "中文原文回退测试", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Translated E2E fixture benefit", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Translated E2E fixture benefit");
  await expect(page.getByText("Machine translated", { exact: true })).toBeVisible();
  await page.goto("/perks?tag=student");
  await page.getByRole("link", { name: "Submit a benefit", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Submit a benefit", exact: true })).toBeVisible();
  await expect(page.getByLabel(/Official link/)).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "Switch to Chinese" }).click();
  await expect(page.getByRole("heading", { name: "提交福利", exact: true })).toBeVisible();
});

test("English server rendering includes navigation, forms, errors, and empty states without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: "http://127.0.0.1:4175" });
  await context.addCookies([{ name: "xf_lang", value: "en", url: "http://127.0.0.1:4175", sameSite: "Lax" }]);
  const page = await context.newPage();
  for (const [path, heading] of [["/events", "Developer events"], ["/vendors", "Vendors"], ["/collections", "Collections"],
    ["/changelog", "Changelog"], ["/feeds?result=invalid", "Subscribe to benefits"], ["/privacy", "Privacy"],
    ["/admin", "Admin review"], ["/me/notifications", "Channel notifications"]]) {
    await page.goto(path!);
    await expect(page.getByRole("heading", { level: 1, name: heading!, exact: true })).toBeVisible();
  }
  await page.goto("/submit?error=invalid");
  await expect(page.getByRole("alert")).toHaveText("Enter a valid official HTTPS link.");
  await expect(page.getByLabel(/Official link/)).toBeVisible();
  await page.goto("/perks?q=NoSuchBenefitForEnglishEmptyState");
  await expect(page.getByText("No benefits match these filters.")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await context.close();
});

test("admin can review a translation, English detail shows reviewed content, and Chinese retains source", async ({ page }) => {
  await page.goto("/admin");
  await page.getByLabel("审核密码").fill("e2e-only-admin-password");
  await page.getByRole("button", { name: "进入审核台" }).click();
  await expect(page.getByRole("button", { name: "退出审核台" })).toBeVisible();
  await page.goto("/admin?tab=translations");
  const translation = page.locator("details.panel", { has: page.locator("summary", { hasText: "中文原文回退测试" }) });
  await translation.locator("summary").click();
  await translation.getByLabel("英文标题", { exact: true }).fill("Human reviewed E2E translation");
  await translation.locator('textarea[name="summary"]').fill("A human edited English benefit summary.");
  await translation.locator('textarea[name="eligibility"]').fill("Eligibility reviewed in an isolated fixture.");
  await translation.locator('textarea[name="steps"]').fill('["Follow the official fixture instructions."]');
  await translation.getByRole("button", { name: "保存并标记人工审核" }).click();
  await expect(page.getByRole("status")).toContainText("英文翻译已保存并标记为人工审核");
  await page.goto("/p/e2e-translation-fallback");
  await expect(page.locator("h1")).toHaveText("中文原文回退测试");
  await page.getByRole("button", { name: "Switch to English" }).click();
  await expect(page.locator("h1")).toHaveText("Human reviewed E2E translation");
  await expect(page.getByText("Reviewed translation", { exact: true })).toBeVisible();
  await expect(page.getByText("Follow the official fixture instructions.")).toBeVisible();
});
