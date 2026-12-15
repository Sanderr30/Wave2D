import { expect, test } from "@playwright/test";

test("courses expose all lectures and consistent plans, even via older bookmarks", async ({
  page,
}) => {
  for (const [program, title] of [
    ["program", "Атомная физика"],
    ["topics", "Общая физика"],
  ]) {
    await page.goto("/#presentations");
    await page.locator(".course-tile").filter({ hasText: title }).click();
    await expect(page).toHaveURL(new RegExp("#" + program + "$"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    const lectures = page.locator(".course-materials .lectures");
    await expect(lectures).toHaveCount(16);
    await expect(lectures.last()).toBeVisible();
    await lectures.nth(1).click();
    await expect(
      page.getByRole("heading", { name: "План лекции" }),
    ).toBeVisible();
    await expect(page.locator(".lecture-plan .primary")).toHaveCount(1);
    await page.getByRole("link", { name: "Запустить" }).click();
    await expect(page.locator(".slide-paper")).toBeVisible();
    await page.getByRole("button", { name: "К плану" }).click();
    await page.getByRole("link", { name: "К программе" }).click();
    await expect(page).toHaveURL(new RegExp("#" + program + "$"));
  }
});

test("graph overlays a saved run and identifies overlap and parameter differences", async ({
  page,
}) => {
  await page.goto("/#lab");
  await expect(
    page.getByRole("link", { name: "Интерактивные опыты" }),
  ).toHaveAttribute("href", "#sandbox?view=interactive");
  await expect(
    page
      .getByRole("navigation", { name: "Вид опытов" })
      .getByRole("link", { name: "Все" }),
  ).toHaveAttribute("href", "#sandbox");
  await page.goto("/#lab/malus");
  const select = page.getByRole("combobox", { name: "Сравнить с запуском" });
  await expect(select).toHaveCount(0);
  await page.getByRole("button", { name: "Сохранить запуск" }).click();
  await select.selectOption({ index: 1 });
  await expect(page.getByText("Кривые совпадают на графике.")).toBeVisible();
  const saved = page.locator('[data-series="saved"]');
  await expect(saved).toBeVisible();
  const savedPath = await saved.getAttribute("d");
  await page
    .getByRole("slider", { name: "Доля линейной поляризации" })
    .press("Home");
  await expect(page.getByText("Кривые совпадают на графике.")).toHaveCount(0);
  await expect(
    page.getByRole("list", { name: "Изменённые параметры" }),
  ).toContainText("1 → 0");
  await expect(saved).toHaveAttribute("d", savedPath!);
  await select.selectOption("");
  await expect(saved).toHaveCount(0);
});

test("reference opens a right drawer and Escape restores the trigger", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1240, height: 760 });
  await page.route("**/api/study/status", (route) =>
    route.fulfill({ json: { available: true, searchAvailable: true } }),
  );
  await page.route("**/api/study/search", (route) =>
    route.fulfill({
      json: {
        results: [
          {
            href: "#lecture/12",
            title: "Поляризация",
            label: "Тема 12",
            text: "Интенсивность поляризованного света",
          },
        ],
      },
    }),
  );
  await page.goto("/#reference");
  await page.getByRole("button", { name: "ИИ-поиск" }).click();
  await page
    .getByRole("textbox", { name: "Поиск по материалам курса" })
    .fill("От чего зависит поляризация?");
  await page.getByRole("button", { name: "Найти по смыслу" }).click();
  const trigger = page.getByRole("button", {
    name: "Обсудить с ИИ",
    exact: true,
  });
  await trigger.click();
  const drawer = page.getByRole("dialog", { name: "ИИ-помощник" });
  await expect(drawer).toBeVisible();
  const bounds = await drawer.boundingBox();
  expect(bounds!.x).toBeGreaterThan(700);
  expect(bounds!.x + bounds!.width).toBe(1240);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("AI search opens the matching lesson section and shows lecture outlines", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/api/study/status", (route) =>
    route.fulfill({ json: { available: true, searchAvailable: true } }),
  );
  await page.route("**/api/study/search", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      query: "Где частица проходит сквозь преграду?",
    });
    await route.fulfill({
      json: {
        results: [
          {
            href: "#lecture/15?section=7",
            title: "Прохождение через конечный барьер",
            label: "Тема 15 · Туннелирование и осциллятор",
            text: String.raw`**Прохождение** волнового пакета с энергией $E < V_0$.`,
            formula: String.raw`T \propto e^{-2\kappa a}`,
          },
          {
            href: "#materials/8",
            title: "Потенциальная яма и барьер",
            label: "Лекция 8 · План занятия",
            text: "Темы:\n\n- Квантовое туннелирование\n- Потенциальная яма",
          },
        ],
      },
    });
  });
  await page.goto("/");
  await page.keyboard.press("Control+k");
  const search = page.getByRole("textbox", {
    name: "Поиск по материалам курса",
  });
  await search.fill("Где частица проходит сквозь преграду?");
  await page.getByRole("button", { name: "ИИ-поиск" }).click();
  await expect(
    page.getByRole("button", { name: "Найти по смыслу" }),
  ).toBeEnabled();
  await search.press("Enter");
  await expect(
    page.getByRole("link", { name: "Потенциальная яма и барьер" }),
  ).toHaveAttribute("href", "#materials/8");
  const section = page.locator(".reference-list article").filter({
    has: page.getByRole("link", { name: "Прохождение через конечный барьер" }),
  });
  await expect(section.locator(".markdown-with-math strong")).toHaveText(
    "Прохождение",
  );
  await expect(section.locator(".markdown-with-math .katex")).toHaveCount(1);
  await expect(section.locator(".formula .katex")).toHaveCount(1);
  await expect(
    page.getByRole("listitem").filter({ hasText: "Квантовое туннелирование" }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
  await page
    .getByRole("link", { name: "Прохождение через конечный барьер" })
    .click();
  await expect(page).toHaveURL(/#lecture\/15\?section=7$/);
  const heading = page.locator("#section-7 h2");
  await expect(heading).toBeInViewport({ ratio: 0.95 });
  await expect(heading).toBeFocused();
  // Keep the fallback font until navigation has finished. The paragraphs
  // above the destination change height once the course fonts arrive.
  const fonts = Promise.withResolvers<void>();
  await page.route(/\.woff2?$/, async (route) => {
    await fonts.promise;
    await route.continue();
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(heading).toBeFocused();
  fonts.resolve();
  await page.waitForLoadState("load");
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(heading).toBeInViewport({ ratio: 0.95 });
  await page.evaluate(() => window.scrollBy(0, window.innerHeight));
  await expect(heading).not.toBeInViewport();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  );
  await expect(heading).not.toBeInViewport();
  const entry = page.locator('.lesson-toc a[href$="section=1"]');
  for (let click = 0; click < 2; click++) {
    // A second visit to the current section does not fire hashchange.
    await entry.click();
    await expect(page.locator("#section-1 h2")).toBeInViewport({ ratio: 0.95 });
  }
});

test("keyword search remains usable when AI search fails", async ({ page }) => {
  await page.route("**/api/study/status", (route) =>
    route.fulfill({ json: { available: true, searchAvailable: true } }),
  );
  await page.route("**/api/study/search", (route) =>
    route.fulfill({
      status: 502,
      json: { error: "Модель сейчас не ответила." },
    }),
  );
  await page.goto("/#reference");
  await page
    .getByRole("textbox", { name: "Поиск по материалам курса" })
    .fill("Классические точки поворота");
  const match = page.getByRole("link", { name: "Классические точки поворота" });
  await expect(match).toBeVisible();
  await page.getByRole("button", { name: "ИИ-поиск" }).click();
  await expect(match).toHaveCount(0);
  await page.getByRole("button", { name: "Найти по смыслу" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Модель сейчас не ответила.",
  );
  await expect(match).toHaveCount(0);
  await page.getByRole("button", { name: "По словам" }).click();
  await expect(match).toBeVisible();
});

test("quantum file actions and assistant are usable on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#sandbox/quantum");
  const toolbar = page.locator(".action-toolbar");
  await expect(
    toolbar.getByRole("link", { name: "Пройти тест" }),
  ).toBeVisible();
  await toolbar.getByText("Файлы", { exact: true }).click();
  await expect(
    toolbar.getByRole("button", { name: "Скачать плотность CSV" }),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await toolbar.getByRole("button", { name: "Скачать плотность CSV" }).click();
  expect((await download).suggestedFilename()).toBe("wave2d-density.csv");
  await toolbar
    .getByRole("button", { name: "ИИ-помощник", exact: true })
    .click();
  await expect(page.getByRole("dialog", { name: "ИИ-помощник" })).toContainText(
    "Двумерный волновой пакет",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
});

test("mobile legacy polarization controls and stage fit without a second page layout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#show/12/9");
  const scene = page.locator(".polarization.embedded-scene");
  await expect(scene).toBeVisible();
  await expect(scene.locator(".polar-wave canvas")).toBeVisible();
  const panel = scene.locator(".polar-controls");
  const plot = scene.locator(".polar-visual");
  await expect(panel).toBeVisible();
  await expect(plot).toBeVisible();
  const area = await scene.boundingBox();
  const controls = await panel.boundingBox();
  const visual = await plot.boundingBox();
  expect(visual!.height).toBeGreaterThan(160);
  expect(controls!.height).toBeLessThan(130);
  expect(visual!.y + visual!.height).toBeLessThanOrEqual(controls!.y + 1);
  expect(controls!.y + controls!.height).toBeLessThan(area!.y + area!.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
  for (const size of [
    { width: 360, height: 780 },
    { width: 320, height: 688 },
  ]) {
    await page.setViewportSize(size);
    await expect(scene.locator(".polar-wave")).toHaveAttribute(
      "data-stacked",
      "",
    );
    const choices = panel.locator(".segmented button");
    await expect(choices).toHaveCount(3);
    await expect
      .poll(() =>
        choices.evaluateAll((buttons) => {
          const y = buttons[0].getBoundingClientRect().y;
          return buttons.every((button) => {
            const r = button.getBoundingClientRect();
            return (
              Math.abs(r.y - y) < 1 &&
              r.x >= 0 &&
              r.right <= innerWidth &&
              r.bottom <=
                document
                  .querySelector(".slide-control")!
                  .getBoundingClientRect().y
            );
          });
        }),
      )
      .toBe(true);
    for (const choice of await choices.all()) {
      await choice.click();
      await expect(choice).toHaveAttribute("aria-pressed", "true");
    }
  }
});

test("generated practice grades and explains an answer and returns to the course bank", async ({
  page,
}) => {
  await page.route("**/api/study/status", (route) =>
    route.fulfill({ json: { available: true } }),
  );
  await page.route("**/api/study/quiz", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ topic: "polarizers" });
    await route.fulfill({
      json: {
        questions: ["Угол", "Интенсивность", "Три фильтра"].map((prompt) => ({
          prompt,
          options: ["Первый", "Второй", "Третий"],
          correct: 1,
          explanation: `Разбор: ${prompt}`,
        })),
      },
    });
  });
  await page.goto("/#practice/polarizers");
  await page.getByRole("button", { name: "Сгенерировать вариант" }).click();
  await expect(page.getByText(/ИИ-вариант/)).toBeVisible();
  for (let i = 0; i < 3; i++) {
    if (i) await page.getByRole("button", { name: "Далее" }).click();
    await page.getByRole("radio", { name: "Второй", exact: true }).check();
  }
  await page.getByRole("button", { name: "Завершить тест" }).click();
  await page.getByRole("button", { name: "Проверить ответы" }).click();
  await expect(page.getByText("Верно 3 из 3")).toBeVisible();
  await expect(page.getByText("Разбор: Интенсивность")).toBeVisible();
  await page.getByRole("button", { name: "Вопросы из курса" }).click();
  await page.getByRole("button", { name: "Начать тест" }).click();
  await expect(page.locator('input[name="predict"]').first()).toBeVisible();
});

test("upstream error leaves the current practice answers available", async ({
  page,
}) => {
  await page.route("**/api/study/status", (route) =>
    route.fulfill({ json: { available: true } }),
  );
  await page.route("**/api/study/quiz", (route) =>
    route.fulfill({
      status: 502,
      json: { error: "Модель сейчас не ответила." },
    }),
  );
  await page.goto("/#practice/polarizers");
  await page.getByRole("button", { name: "Начать тест" }).click();
  const choice = page.locator('input[name="predict"][value="0"]');
  await choice.check();
  await page.getByRole("button", { name: "Действия с тестом" }).click();
  await page.getByRole("button", { name: "Сгенерировать вариант" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Модель сейчас не ответила.",
  );
  await expect(choice).toBeChecked();
});

test("configured assistant sends a question with its current graph snapshot", async ({
  page,
}) => {
  await page.route("**/api/study/status", (route) =>
    route.fulfill({ json: { available: true } }),
  );
  await page.route("**/api/study/ask", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      question: "Откуда минимум?",
      context: { kind: "graph", modelId: "malus" },
    });
    await route.fulfill({
      json: { answer: "В идеальной модели cos² θ = 0 при θ = 90°." },
    });
  });
  await page.goto("/#lab/malus");
  await page.getByRole("button", { name: "Объяснить график с ИИ" }).click();
  const drawer = page.getByRole("dialog", { name: "ИИ-помощник" });
  await drawer
    .getByRole("textbox", { name: "Ваш вопрос" })
    .fill("Откуда минимум?");
  await drawer.getByRole("button", { name: "Отправить вопрос" }).click();
  await expect(
    drawer.getByText("В идеальной модели cos² θ = 0 при θ = 90°."),
  ).toBeVisible();
});
