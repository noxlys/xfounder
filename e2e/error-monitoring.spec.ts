import { expect, test } from "@playwright/test";

test("error reporting stores allowlisted diagnostic metadata and appears in admin only", async ({ page }) => {
  const requestId = "123e4567-e89b-12d3-a456-426614174001";
  const rawDigest = "private-stack-fragment-and-token";
  const report = await page.request.post("/api/errors", { data: {
    requestId, appVersion: "e2e-build", category: "TypeError", digest: rawDigest,
    message: "private form body", stack: "Authorization: bearer secret", url: "/private?token=secret",
  } });
  expect(report.status()).toBe(202);
  const invalid = await page.request.post("/api/errors", { data: {
    requestId: "invalid", appVersion: "e2e-build", category: "TypeError", digest: rawDigest,
  } });
  expect(invalid.status()).toBe(400);

  await page.goto("/admin");
  await page.getByLabel("审核密码").fill("e2e-only-admin-password");
  await page.getByRole("button", { name: "进入审核台" }).click();
  await page.getByRole("link", { name: /前台错误/ }).click();
  await expect(page.getByText(requestId)).toBeVisible();
  await expect(page.getByText("fixture-build")).toBeVisible();
  await expect(page.getByText("e2e-build")).toBeVisible();
  await expect(page.getByRole("cell", { name: "TypeError" })).toHaveCount(2);
  await expect(page.getByText(rawDigest)).toHaveCount(0);
  await expect(page.getByText("private form body")).toHaveCount(0);
  await expect(page.getByText("Authorization: bearer secret")).toHaveCount(0);
});
