import { audienceRoute } from "../tests/audienceRoute";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { wave2dApi } from "../../integration/site-api.mjs";
import { wave2dRoomGateway } from "../../integration/room-gateway.mjs";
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
        await expect(page.locator(".wave-toast")).toContainText("503");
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

test("the verified ISU allowlist gates the editor and site profiles isolate drafts", async ({
  page,
  baseURL,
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
  const origin = new URL(baseURL!).origin;
  const gateway = wave2dRoomGateway({
    publicBase: origin + "/",
    upstream: "http://127.0.0.1:14419/",
    identityKey: process.env.WAVE2D_TEST_ROOM_BRIDGE!,
    readSession: () =>
      stalled
        ? null
        : {
            id,
            isu: id === "A" ? "654321" : id === "B" ? "654322" : "654323",
            role: id === "C" ? "admin" : "student",
          },
  });
  await page.route("**/api/slides/**", async (route) => {
    const r = route.request();
    const res = await gateway(
      new Request(r.url(), {
        method: r.method(),
        headers: await r.allHeaders(),
        body: r.postData(),
      }),
    );
    expect(res).toBeTruthy();
    await route.fulfill({
      status: res.status,
      headers: Object.fromEntries(res.headers),
      body: await res.text(),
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
  await expect(page.getByText("Администратор", { exact: true })).toBeVisible();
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
  id = "C";
  await page.reload();
  await expect(
    page.getByText("Редактор доступен администратору"),
  ).toBeVisible();
  await expect(name).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Материалы", exact: true }),
  ).toHaveCount(0);
  stalled = true;
  await page.reload();
  await expect(page.locator(".access-panel")).toBeVisible();
  await expect(name).toHaveCount(0);
  await expect(page.getByText(/Материал Б/)).toHaveCount(0);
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

test("a site's verified roster survives a device change and appears only in the lecturer's CSV under /wave2d/", async ({
  page: teacher,
  browser,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  // Run the two site-side handlers in Node. Only an opaque ID and display
  // name go to the client. The private key never goes into a browser request.
  const attach = async (
    page: Page,
    role: "student" | "teacher",
    isu: string,
  ) => {
    const readSession = () => ({
      id: "profile-" + role,
      name: role === "student" ? "Студент" : "Преподаватель",
      role,
      isu,
    });
    const site = wave2dApi({ origin, readSession });
    const rooms = wave2dRoomGateway({
      publicBase: origin + "/wave2d/",
      upstream: "http://127.0.0.1:14419/",
      identityKey: process.env.WAVE2D_TEST_ROOM_BRIDGE!,
      readSession,
    });
    await page.route(origin + "/**", async (route) => {
      const r = route.request();
      const path = new URL(r.url()).pathname;
      const req = new Request(r.url(), {
        method: r.method(),
        headers: await r.allHeaders(),
        body: r.postData(),
      });
      const api = path.startsWith("/api/wave2d/")
        ? await site(req)
        : await rooms(req);
      if (api) {
        const body = await api.text();
        if (path.endsWith("/slides/status"))
          expect(JSON.parse(body).isu).toBe(isu);
        else if (!path.endsWith("/results"))
          expect(body).not.toContain('"isu":');
        await route.fulfill({
          status: api.status,
          headers: Object.fromEntries(api.headers),
          body,
        });
      } else if (path === "/wave2d/wave2d-config.js") {
        await route.fulfill({
          contentType: "application/javascript",
          body: config,
        });
      } else {
        expect(path.startsWith("/wave2d/")).toBeTruthy();
        await route.fulfill({
          response: await route.fetch({
            url: r.url().replace(origin + "/wave2d/", origin + "/"),
          }),
        });
      }
    });
  };
  await attach(teacher, "teacher", "123401");
  await teacher.goto("/wave2d/" + audienceRoute(12));
  await teacher.getByRole("button", { name: "Показать QR" }).click();
  const link = teacher.getByRole("link", { name: "Ссылка для участников" });
  await expect(link).toHaveAttribute(
    "href",
    /^http:\/\/127\.0\.0\.1:14173\/wave2d\/#classroom\/[A-F0-9]{6}$/,
  );
  const url = (await link.getAttribute("href"))!;
  for (const index of [1, 0]) {
    const student = await browser.newPage({
      viewport: { width: 375, height: 720 },
    });
    try {
      await attach(student, "student", "123402");
      await student.goto(url);
      await expect(
        student.getByText("Ведущий получит ваш номер ИСУ вместе с ответами."),
      ).toBeVisible();
      await expect(student.getByRole("radio")).toHaveCount(0);
      await student.getByRole("button", { name: "Участвовать" }).click();
      if (index === 0) {
        await expect(student.getByRole("radio").nth(1)).toBeChecked();
      }
      await student.getByRole("radio").nth(index).check();
      await student
        .getByRole("button", {
          name: index ? "Отправить ответ" : "Изменить ответ",
        })
        .click();
      await expect(
        student.getByText("Ответ принят.", { exact: true }),
      ).toBeVisible();
      await expect(
        student.getByRole("button", { name: "Скачать результаты" }),
      ).toHaveCount(0);
    } finally {
      await student.close();
    }
  }
  await expect(teacher.getByText("Участников: 1 · Ответов: 1")).toBeVisible();
  await teacher
    .getByRole("button", { name: "Закрыть голосование и показать ответ" })
    .click();
  // A new device has no seat token. Only the original ISU may resume a closed round.
  for (const isu of ["123403", "123402"]) {
    const reader = await browser.newPage({
      viewport: { width: 375, height: 720 },
    });
    try {
      await attach(reader, "student", isu);
      await reader.goto(url);
      await expect(
        reader.getByText("Голосование закрыто", { exact: true }),
      ).toBeVisible();
      await expect(reader.getByRole("radio")).toHaveCount(0);
      await reader
        .getByRole("button", { name: "Открыть свой разбор" })
        .click({ timeout: 3000 });
      if (isu === "123402") {
        await expect(reader.getByText(/Верный ответ:/)).toBeVisible();
        await expect(reader.getByRole("radio").first()).toBeChecked();
        await expect(reader.getByRole("radio").first()).toBeDisabled();
      } else {
        await expect(
          reader.getByText(/Дождитесь следующего вопроса/),
        ).toBeVisible();
        await expect(reader.getByRole("radio")).toHaveCount(0);
        await expect(reader.getByText(/Верный ответ:/)).toHaveCount(0);
      }
    } finally {
      await reader.close();
    }
  }
  const [file] = await Promise.all([
    teacher.waitForEvent("download"),
    teacher.getByRole("button", { name: "Скачать результаты" }).click(),
  ]);
  const rows = (await readFile(await file.path(), "utf8"))
    .trim()
    .split(/\r?\n/);
  expect(rows.length).toBe(2);
  expect(rows[1]).toContain('"1";"123402";"";"1";');
  expect(rows[1]).toContain(';"Верно"');
  await expect(teacher.locator("body")).not.toContainText("123402");
});
