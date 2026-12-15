import { audienceRoute } from "../tests/audienceRoute";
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
    const account = page.getByRole("button", { name: "Аккаунт" });
    await account.click();
    await expect(
      page.getByRole("link", { name: "Войти", exact: true }),
    ).toHaveAttribute("href", origin + "/auth/login?returnTo=%2Fwave2d%2F");
    await expect(page.getByText("Демо-вход")).toHaveCount(0);
    user = "A";
    await page.reload();
    await account.click();
    await expect(page.getByText("Студент A", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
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
    await account.click();
    await expect(page.getByText("Студент B", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(mark).toBeEnabled();
    if (mode === "local") {
      await page.goto("/wave2d/" + audienceRoute(12));
      await page.getByRole("button", { name: "Показать QR" }).click();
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

test("site accounts isolate local slides and never reuse another lecturer's tab credential", async ({
  page,
}) => {
  let id = "A",
    stalled = false;
  await page.route("**/wave2d-config.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: 'window.WAVE2D_CONFIG={mockItmoId:true,apiBase:"/api/wave2d",loginPath:"/site/login",logoutPath:"/site/logout",progress:false}',
    }),
  );
  await page.route("**/api/wave2d/session", (r) => {
    if (stalled) return r.fulfill({ status: 503, body: "unavailable" });
    return r.fulfill({
      json: {
        user: id
          ? {
              id,
              name: "Профиль " + id,
              role: id === "A" ? "teacher" : "student",
            }
          : null,
      },
    });
  });
  await page.route("**/site/logout", (r) =>
    r.fulfill({
      body: "Выход выполнен",
      contentType: "text/plain;charset=utf-8",
    }),
  );
  const name = page.getByRole("textbox", {
    name: "Название лекции",
    exact: true,
  });
  const account = page.getByRole("button", { name: "Аккаунт", exact: true });
  const title = "Формулы занятия А";
  await page.goto("/#author");
  await name.fill(title);
  await expect(name).toHaveValue(title);
  await account.click();
  await expect(page.getByText("Преподаватель", { exact: true })).toBeVisible();
  await expect(page.getByText(/тестовый режим/)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    sessionStorage.setItem("wave2d.slides.session", "unit-test-only");
    sessionStorage.setItem(
      "wave2d.slides.session.owner",
      "site.user.A.wave2d.slides.session",
    );
  });
  id = "B";
  await page.reload();
  await expect(name).toBeVisible();
  await expect(name).not.toHaveValue(title);
  expect(
    await page.evaluate(() => sessionStorage.getItem("wave2d.slides.session")),
  ).toBeNull();
  await name.fill("Материал Б");
  await page.getByRole("button", { name: "Материалы", exact: true }).click();
  await expect(page.locator(".saved-draft")).toHaveCount(1);
  await expect(page.locator(".saved-draft")).toContainText("Материал Б");
  stalled = true;
  await page.reload();
  await expect(name).toBeVisible();
  await expect(name).not.toHaveValue("Материал Б");
  await page.getByRole("button", { name: "Материалы", exact: true }).click();
  await expect(page.locator(".saved-draft")).toHaveCount(0);
  stalled = false;
  id = "A";
  await page.reload();
  await expect(name).toHaveValue(title);
  await page.evaluate(() =>
    sessionStorage.setItem("wave2d.slides.session", "unit-test-only"),
  );
  await account.click();
  await page.getByRole("link", { name: "Выйти", exact: true }).click();
  await expect(page).toHaveURL(/\/site\/logout$/);
  expect(
    await page.evaluate(() => sessionStorage.getItem("wave2d.slides.session")),
  ).toBeNull();
});
