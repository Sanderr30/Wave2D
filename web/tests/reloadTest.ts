import { expect, type Page } from "@playwright/test";

// Firefox's Playwright page.reload() can navigate afresh and discard the
// current history entry. A test must resume only on an actual refresh.
export async function reloadTest(page: Page) {
  await Promise.all([
    page.waitForEvent("load"),
    page.evaluate(() => location.reload()),
  ]);
  const navigationType = await page.evaluate(
    () =>
      (
        performance.getEntriesByType(
          "navigation",
        )[0] as PerformanceNavigationTiming
      ).type,
  );
  expect(navigationType).toBe("reload");
}
