import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const route of ["/", "/perks", "/perks?view=list", "/me", "/vendors", "/collections", "/p/e2e-fixture-benefit"]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`mobile ${route} has no WCAG 2.1 A/AA violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      if (route.startsWith("/p/")) await expect(page.locator("h1")).toHaveText("Isolated E2E fixture benefit");
      await expect(page.locator("main")).toBeVisible();
      const widths = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth }));
      expect(widths.document, `Unexpected horizontal overflow: ${JSON.stringify(widths)}`).toBeLessThanOrEqual(widths.viewport);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(results.violations, JSON.stringify(results.violations.map(({ id, impact, description, nodes }) => ({
        id, impact, description, elements: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
      })), null, 2)).toEqual([]);
    });
  }
}
