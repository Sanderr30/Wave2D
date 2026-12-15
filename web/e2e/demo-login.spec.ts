import { expect, test } from "@playwright/test";

test("mock profiles preserve its own progress across reload, sign-out and sign-in", async ({
  page,
}) => {
  await page.goto("/#lecture/12");
  const switchTo = async (name: string) => {
    await page.getByRole("button", { name: "Аккаунт", exact: true }).click();
    await page
      .getByRole("group", { name: "Аккаунт" })
      .getByRole("button", { name, exact: true })
      .click();
  };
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

  await switchTo("Студент");
  await expect(page.getByRole("button", { name: "Аккаунт" })).toHaveText("АВ");
  await expect(mark).toBeVisible();

  await page.goto("/#lecture/13");
  await mark.click();
  await page.reload();
  await expect(completed).toBeVisible();
  await switchTo("Преподаватель");
  await expect(mark).toBeVisible();
  await switchTo("Администратор");
  await expect(mark).toBeVisible();
  await switchTo("Выйти");
  await expect(mark).toBeVisible();
  await page.goto("/#lecture/12");
  await expect(completed).toBeVisible();

  await switchTo("Студент");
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
  await page.getByRole("button", { name: "Аккаунт" }).click();
  await expect(
    page.getByRole("link", { name: "Войти", exact: true }),
  ).toHaveAttribute("href", /\/auth\/login$/);
  await expect(
    page.getByRole("button", { name: "Преподаватель", exact: true }),
  ).toHaveCount(0);
});

test("account, history and student access are isolated per tab and profile", async ({
  page,
  context,
}) => {
  await page.goto("/#reference");
  const account = page.getByRole("button", { name: "Аккаунт", exact: true });
  await account.click();
  const panel = page.getByRole("group", { name: "Аккаунт" });
  await panel.getByRole("button", { name: "Преподаватель" }).click();
  await page
    .getByRole("button", { name: "Интерференция", exact: true })
    .click();
  const input = page.getByRole("textbox", {
    name: "Поиск по материалам курса",
  });
  await input.press("Enter");
  await page.getByRole("button", { name: "Очистить поиск" }).click();
  const history = page.getByRole("heading", { name: "Недавние запросы" });
  await expect(history).toBeVisible();
  const other = await context.newPage();
  await other.goto("/#reference");
  await other.getByRole("button", { name: "Аккаунт" }).click();
  await expect(other.getByText("Гость", { exact: true })).toBeVisible();
  await expect(
    other.getByRole("heading", { name: "Недавние запросы" }),
  ).toHaveCount(0);
  await other.close();
  await page.evaluate(() =>
    sessionStorage.setItem("wave2d.slides.session", "profile-bound"),
  );
  await account.click();
  await panel.getByRole("button", { name: "Студент" }).click();
  expect(
    await page.evaluate(() => sessionStorage.getItem("wave2d.slides.session")),
  ).toBeNull();
  await expect(history).toHaveCount(0);
  await account.click();
  await panel.getByRole("button", { name: "Преподаватель" }).click();
  await expect(history).toBeVisible();
  await page
    .getByRole("button", { name: "Удалить запрос «Интерференция»" })
    .click();
  await expect(history).toHaveCount(0);
  await page.reload();
  await expect(history).toHaveCount(0);
  for (const path of [
    "#course",
    "#program",
    "#materials/2",
    "#author",
    "#show/5/0",
    "#saved",
    "#practice",
    "#lab",
    "#sandbox/induction",
  ]) {
    await page.goto("/" + path);
    await expect(account).toBeVisible();
  }
});
test("share menu floats without resizing the toolbar and closes on Escape or selection", async ({
  page,
}) => {
  for (const width of [1340, 375]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/#sandbox/induction");
    const toolbar = page.locator(".workshop-export");
    const trigger = page.getByRole("button", {
      name: "Поделиться",
      exact: true,
    });
    await trigger.scrollIntoViewIfNeeded();
    const before = await toolbar.boundingBox();
    await trigger.click();
    const action = page.getByRole("button", { name: "Ссылка на настройки" });
    await expect(action).toBeInViewport({ ratio: 1 });
    expect((await toolbar.boundingBox())!.height).toBe(before!.height);
    await page.keyboard.press("Escape");
    await expect(action).toBeHidden();
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: undefined,
        configurable: true,
      });
      document.execCommand = () => false;
    });
    await trigger.click();
    await action.click();
    await expect(action).toBeHidden();
    const url = page.getByLabel("Ссылка на опыт", { exact: true });
    await expect(url).toBeFocused();
    await expect(url).toHaveValue(/#sandbox\/induction\?settings=/);
    expect(
      await url.evaluate(
        (el: HTMLInputElement) =>
          el.selectionStart === 0 && el.selectionEnd === el.value.length,
      ),
    ).toBe(true);
    await page.evaluate(() => {
      document.execCommand = (cmd) => {
        if (
          cmd !== "copy" ||
          !(document.activeElement instanceof HTMLTextAreaElement)
        )
          return false;
        const el = document.activeElement;
        document.documentElement.dataset.lastCopied = el.value.slice(
          el.selectionStart,
          el.selectionEnd,
        );
        return true;
      };
    });
    const expected = await url.inputValue();
    await trigger.click();
    await action.click();
    await expect(url).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute(
      "data-last-copied",
      expected,
    );
  }
});

test("student skips the QR slide, can open its lab and test from the course, and return", async ({
  page,
}) => {
  const address = "/#show/atomic-1/9?course=wave2d-atomic";
  await page.goto(address);
  const account = page.getByRole("button", { name: "Аккаунт", exact: true });
  const panel = page.getByRole("group", { name: "Аккаунт" });
  await account.click();
  await panel.getByRole("button", { name: "Студент" }).click();
  await expect(page.getByRole("button", { name: "Показать QR" })).toHaveCount(
    0,
  );
  await expect(page.locator(".audience-task")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Выбрать слайд" }).click();
  await expect(
    page.getByRole("dialog").getByRole("button", { name: /QR ·/ }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto("/#program?tab=experiments");
  await page
    .locator('.course-materials a[href^="#sandbox/polarizers"]')
    .click();
  await expect(page).toHaveURL(/#sandbox\/polarizers\?course=wave2d-atomic/);
  await page.getByRole("link", { name: "Пройти тест" }).click();
  await expect(page).toHaveURL(/#practice\/polarizers\?course=wave2d-atomic/);
  await page.getByRole("link", { name: "К курсу" }).click();
  await expect(page).toHaveURL(/#program\?tab=tests/);
  await page.goto(address);
  await account.click();
  await panel.getByRole("button", { name: "Преподаватель" }).click();
  await expect(page.getByRole("button", { name: "Показать QR" })).toBeVisible();
});
