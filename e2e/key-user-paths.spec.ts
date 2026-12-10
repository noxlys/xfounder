import { expect, test } from "@playwright/test";

test("filter, detail, submission, reviewed publication, and filtered RSS use isolated data", async ({ page }) => {
  await page.goto("/perks?tag=student");
  await expect(page.getByRole("heading", { name: "福利库" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Isolated E2E fixture benefit" })).toBeVisible();
  await page.getByRole("link", { name: "Isolated E2E fixture benefit" }).click();
  await expect(page).toHaveURL(/\/p\/e2e-fixture-benefit/);
  await expect(page.locator("h1")).toHaveText("Isolated E2E fixture benefit");

  await page.goto("/submit");
  await page.getByLabel(/官方链接/).fill("https://fixtures.invalid/benefits/submitted-by-e2e");
  await page.getByLabel("福利名称").fill("E2E submitted suggestion");
  await page.getByLabel("补充说明").fill("Isolated submission fixture; no external notification configured.");
  await page.getByRole("button", { name: "提交审核" }).click();
  await expect(page.getByRole("status")).toContainText("待审核");

  await page.goto("/admin");
  await page.getByLabel("审核密码").fill("e2e-only-admin-password");
  await page.getByRole("button", { name: "进入审核台" }).click();
  const reviewCard = page.locator("details.review-card", { hasText: "E2E publish candidate" });
  await expect(reviewCard).toBeVisible();
  await reviewCard.locator("summary").click();
  await reviewCard.locator('input[name="slug"]').fill("e2e-published-benefit");
  await reviewCard.locator('input[name="note"]').fill("Verified in isolated E2E fixture");
  await reviewCard.getByRole("button", { name: "通过并发布" }).click();
  await expect(page.getByRole("status")).toContainText("保存成功");

  await page.goto("/p/e2e-published-benefit");
  await expect(page.locator("h1")).toHaveText("Isolated E2E fixture benefit");
  const rss = await page.request.get("/rss?tag=student");
  expect(rss.ok()).toBeTruthy();
  expect(rss.headers()["content-type"]).toContain("application/rss+xml");
  expect(await rss.text()).toContain("e2e-published-benefit");
});
