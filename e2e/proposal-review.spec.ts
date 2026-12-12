import { expect, test } from "@playwright/test";

test("proposal field decisions preserve field diffs, signal context, confidence, versioning, and audit trail", async ({ page }) => {
  await page.goto("/admin");
  await page.getByLabel("审核密码").fill("e2e-only-admin-password");
  await page.getByRole("button", { name: "进入审核台" }).click();
  await expect(page.getByRole("button", { name: "退出审核台" })).toBeVisible();
  await page.goto("/admin?tab=proposals");
  const proposal = page.locator("details.review-card", { hasText: "Official page changed" });
  await proposal.locator("summary").click();
  await expect(proposal.locator("summary")).toContainText("变更置信度 80%");
  await expect(proposal).toContainText("broken · terms · 权重 1");
  await expect(proposal).toContainText("changed · link · 权重 0.3");
  const value = proposal.locator("dl.diff > div").filter({ hasText: "value" });
  await expect(value).toContainText("学生开发者工具包");
  await expect(value).toContainText("Isolated proposal value");
  await value.getByRole("button", { name: "接受此字段" }).click();
  await expect(page.getByRole("status")).toContainText("保存成功");

  await page.goto("/admin?tab=proposals");
  const pending = page.locator("details.review-card", { hasText: "Official page changed" });
  await pending.locator("summary").click();
  const vendor = pending.locator("dl.diff > div").filter({ hasText: "vendor" });
  await vendor.getByRole("button", { name: "驳回此字段" }).click();
  await expect(page.getByRole("status")).toContainText("保存成功");
  await expect(page.locator("details.review-card", { hasText: "Official page changed" })).toHaveCount(0);
  await page.goto("/admin?tab=audit");
  const audit = page.getByRole("row").filter({ hasText: "perk: e2e-fixture-benefit" });
  await expect(audit.getByText("proposal.field.accept")).toBeVisible();
  await expect(audit.getByText("proposal.field.dismiss")).toBeVisible();

  await page.goto("/p/e2e-fixture-benefit");
  await expect(page.locator("main")).toContainText("Isolated proposal value");
  await expect(page.locator("main")).toContainText("Fixture vendor");
  await expect(page.locator("main")).toContainText("版本 2");
});
