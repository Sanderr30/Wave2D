import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { wave2dApi } from "../../integration/site-api.mjs";
import type { Progress } from "../src/platform/host";

const config = readFileSync(
  new URL("../../integration/wave2d-config.js", import.meta.url),
  "utf8",
);

for (const mode of ["local", "remote", "unavailable"]) {
  test(`course under /wave2d/ with ${mode} progress`, async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    let user = "",
      reads = 0,
      writes = 0;
    const saved = new Map<string, Progress>();
    const handler = wave2dApi({
      origin,
      readSession: () =>
        user
          ? { id: user, name: "Студент " + user, csrfToken: "test-" + user }
          : null,
      progress: {
        load(id: string) {
          reads++;
          if (mode === "unavailable") throw new Error("storage offline");
          return saved.get(id);
        },
        save(id: string, value: Progress) {
          writes++;
          saved.set(id, value);
        },
      },
    });
    await page.route("**/api/wave2d/**", async (route) => {
      const r = route.request();
      const response = await handler(
        new Request(r.url(), {
          method: r.method(),
          headers: await r.allHeaders(),
          body: r.postData(),
        }),
      );
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      });
    });
    const outside: string[] = [];
    page.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      if (
        r.url().startsWith(origin) &&
        !path.startsWith("/wave2d/") &&
        !path.startsWith("/api/wave2d/")
      )
        outside.push(path);
    });
    await page.route(origin + "/wave2d/**", async (route) => {
      const url = route
        .request()
        .url()
        .replace(origin + "/wave2d/", origin + "/");
      if (url === origin + "/wave2d-config.js") {
        await route.fulfill({
          contentType: "application/javascript",
          body:
            config +
            (mode === "local" ? "" : "\nwindow.WAVE2D_CONFIG.progress = true;"),
        });
      } else {
        // Model a reverse proxy. Rewriting the browser request URL makes
        // WebKit resolve nested CSS and module imports from the server root.
        await route.fulfill({ response: await route.fetch({ url }) });
      }
    });
    await page.goto("/wave2d/#lecture/5");
    await expect(
      page.getByRole("link", { name: "Войти", exact: true }),
    ).toHaveAttribute("href", origin + "/auth/login?returnTo=%2Fwave2d%2F");
    await expect(page.getByText("Демо-вход")).toHaveCount(0);
    user = "A";
    await page.reload();
    await expect(page.getByText("Студент A", { exact: true })).toBeVisible();
    const mark = page.getByRole("button", {
      name: "Отметить изученной",
      exact: true,
    });
    await mark.click();
    await expect(page.getByText("Изучено · снять отметку")).toBeVisible();
    if (mode === "remote") {
      await expect.poll(() => saved.get("A")?.completed).toEqual([5]);
      await page.evaluate(() => localStorage.clear());
    } else {
      if (mode === "unavailable")
        await expect(page.locator(".host-status")).toContainText("503");
      expect(writes).toBe(0);
      if (mode === "local") expect(reads).toBe(0);
    }
    await page.reload();
    await expect(page.getByText("Изучено · снять отметку")).toBeVisible();
    user = "B";
    await page.reload();
    await expect(page.getByText("Студент B", { exact: true })).toBeVisible();
    await expect(mark).toBeEnabled();
    if (mode === "local") {
      await page.goto("/wave2d/#lecture/12");
      await page
        .getByRole("button", { name: "Задание для аудитории", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Запустить задание", exact: true })
        .click();
      const invite = page.getByRole("link", { name: "Ссылка для участников" });
      await expect(invite).toHaveAttribute(
        "href",
        /^http:\/\/127\.0\.0\.1:14173\/wave2d\/#classroom\/[A-F0-9]{6}$/,
      );
    }
    expect(outside).toEqual([]);
  });
}

test("classical, stationary and coherent oscillators share navigation on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/#lab/oscillator");
  const readings = page.locator(".model-readings");
  await expect(readings).toContainText("3,142 с");
  await expect(readings).toContainText("Полная энергия2 Дж");
  await page.getByText("Критическое", { exact: true }).click();
  await expect(readings).not.toContainText("Период T");
  await page.getByRole("link", { name: "Уровни энергии", exact: true }).click();
  await expect(page.locator("[data-position]")).toHaveCount(2);
  await page.getByRole("link", { name: "Волновой пакет", exact: true }).click();
  await page.getByText("Через полпериода").click();
  await expect(page.locator("[data-position]")).toHaveAttribute(
    "data-position",
    "-2",
  );
  await page.getByRole("button", { name: "Изменять время" }).click();
  await expect(page.locator("[data-position]")).not.toHaveAttribute(
    "data-position",
    "-2",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
