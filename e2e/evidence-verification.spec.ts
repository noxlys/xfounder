import { expect, test } from "@playwright/test";

test("legacy benefits without snapshots stay browsable, lose verification badges, and appear in the admin checklist", async ({ page }) => {
  await page.goto("/p/e2e-unverified");
  await expect(page.locator("h1")).toHaveText("Unverified evidence fixture");
  await expect(page.locator(".feedback-panel")).toContainText("待核验");
  await expect(page.locator(".feedback-panel")).not.toContainText("今天核验");
  await expect(page.getByText("快照证据待补充", { exact: true }).first()).toBeVisible();
  await page.goto("/admin");
  await page.getByLabel("审核密码").fill("e2e-only-admin-password");
  await page.getByRole("button", { name: "进入审核台" }).click();
  await expect(page.getByRole("button", { name: "退出审核台" })).toBeVisible();
  await page.goto("/admin?tab=evidence");
  await expect(page.getByRole("heading", { name: "官方来源核验清单" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Unverified evidence fixture", exact: true })).toBeVisible();
  await expect(page.getByText(/证据 eligibility/)).toBeVisible();
  await expect(page.getByText(/证据 official/)).toBeVisible();
});
