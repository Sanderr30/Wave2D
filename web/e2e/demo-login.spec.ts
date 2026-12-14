import { expect, test } from "@playwright/test";

test("demo login preserves its own progress across reload, sign-out and sign-in", async ({
  page,
}) => {
  await page.goto("/#lecture/12");
  const mark = page.getByRole("button", {
    name: "Отметить изученной",
    exact: true,
  });
  const completed = page.getByRole("button", {
    name: "Изучено · снять отметку",
    exact: true,
  });
  await mark.click();
  await expect(completed).toBeVisible();

  await page.getByRole("button", { name: "Демо-вход", exact: true }).click();
  await expect(
    page.getByText("Демо-студент · профиль в этом браузере"),
  ).toBeVisible();
  await expect(mark).toBeVisible();

  await page.goto("/#lecture/13");
  await mark.click();
  await page.reload();
  await expect(completed).toBeVisible();
  await page
    .getByRole("button", { name: "Выйти из демо", exact: true })
    .click();
  await expect(mark).toBeVisible();
  await page.goto("/#lecture/12");
  await expect(completed).toBeVisible();

  await page.getByRole("button", { name: "Демо-вход", exact: true }).click();
  await expect(mark).toBeVisible();
  await page.goto("/#lecture/13");
  await expect(completed).toBeVisible();
});

test("the fallback is suppressed once a real login link is configured", async ({
  page,
}) => {
  await page.route("**/wave2d-config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: 'window.WAVE2D_CONFIG = { demoLogin: true, loginPath: "/auth/login" };',
    }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Войти", exact: true }),
  ).toHaveAttribute("href", /\/auth\/login$/);
  await expect(
    page.getByRole("button", { name: "Демо-вход", exact: true }),
  ).toHaveCount(0);
});
