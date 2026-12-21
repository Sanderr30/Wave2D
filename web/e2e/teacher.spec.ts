import { localRole } from "../tests/localRole";
test.beforeEach(async ({ page }) => localRole(page, "admin"));
import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { example } from "../private/legacyExample";
import { experiments } from "../src/platform/models";

const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true });
const sample = JSON.stringify({
  version: 1,
  lessons: [
    example,
    {
      id: "energy",
      title: "Единицы энергии",
      text: "",
      experiment: "",
      questions: [
        {
          prompt: "В чём измеряется энергия в СИ?",
          options: ["Ватт", "Джоуль"],
          correct: 1,
          explanation: "Ватт измеряет мощность.",
        },
      ],
    },
  ],
});
async function create(page: Page, name: string) {
  await btn(page, "Материалы").click();
  await btn(page, "Новая лекция").click();
  const dialog = page.getByRole("dialog");
  const title = dialog.getByLabel("Название лекции");
  await expect(title).toBeFocused();
  await title.fill(name);
  await dialog.getByRole("button", { name: "Создать" }).click();
  await expect(field(page, "Заголовок слайда")).toHaveValue(name);
}
async function backup(page: Page) {
  await btn(page, "Материалы").click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    btn(page, "Скачать копию").click(),
  ]);
  await btn(page, "Закрыть").click();
  const body = await readFile(await file.path(), "utf8");
  return { file, body };
}

test("edit visually, validate, present, reload and reopen a downloaded copy without a server", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Редактор" }).click();
  await expect(page).toHaveURL(/#author$/);
  await field(page, "Текст слайда").click();
  await expect(field(page, "Текст слайда")).toBeFocused();
  await field(page, "Текст слайда").fill("Сравните периоды");
  await btn(page, "Слайд 2. Период колебаний").click();
  await expect(page.locator(".slide-paper .katex")).toBeVisible();
  const formula = field(page, "Формула");
  await expect(formula).toHaveCount(0);
  await btn(page, "Изменить формулу").click();
  await expect(formula).toBeFocused();
  await expect(page.locator(".equation-area .katex")).toHaveCount(0);
  await formula.selectText();
  await page.keyboard.press("Backspace");
  await expect(formula).toBeFocused();
  await page.keyboard.type("T=2");
  await expect(formula).toHaveValue("T=2");
  await formula.press("Enter");
  await expect(formula).toHaveCount(0);
  await btn(page, "Изменить формулу").press("Enter");
  await formula.fill("T=42");
  await formula.press("Escape");
  await btn(page, "Изменить формулу").click();
  await expect(formula).toHaveValue("T=2");
  await btn(page, "Слайд 3. Масса и период").click();
  await btn(page, "Пуск").click();
  await expect(
    page.getByRole("slider", { name: "Маркер графика" }),
  ).not.toHaveValue("0");
  await btn(page, "Пауза").click();
  const cursor = page.getByRole("slider", { name: "Маркер графика" });
  await cursor.fill("0.999");
  await btn(page, "Пуск").click();
  await expect(cursor).toHaveValue("1");
  await btn(page, "Пуск").click();
  await expect(cursor).not.toHaveValue("1");
  await btn(page, "Пауза").click();
  await create(page, "Сила и энергия");
  await field(page, "Текст слайда").fill("Нажмите **Далее**");
  await btn(page, "Слайд").click();
  await expect(
    page.getByRole("dialog").locator(".template-picker button"),
  ).toHaveCount(5);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Текст и формула" })
    .click();
  await field(page, "Заголовок слайда").fill("Упругая сила");
  await btn(page, "Формула").click();
  await expect(field(page, "Формула")).toBeFocused();
  await field(page, "Формула").fill(String.raw`F=\frac{k`);
  await expect(field(page, "Формула")).toHaveAttribute("aria-invalid", "true");
  await btn(page, "Показ").click();
  await expect(page.getByRole("alert")).toContainText("Проверьте формулу");
  await expect(field(page, "Формула")).toBeFocused();
  await field(page, "Формула").fill("F_x=-kx");
  await field(page, "Формула").press("Enter");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.locator(".slide-paper .katex")).toBeVisible();
  await btn(page, "Вопрос с QR").click();
  await btn(page, "Показ").click();
  await expect(page.getByRole("alert")).toContainText("Введите вопрос");
  await expect(field(page, "Текст вопроса")).toBeFocused();
  await expect(btn(page, "Скачать копию")).toHaveCount(0);
  await field(page, "Текст вопроса").fill("В чём измеряется энергия в СИ?");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await field(page, "Вариант 1").fill("Ватт");
  await field(page, "Вариант 2").fill(" ватт ");
  await btn(page, "Показ").click();
  await expect(page.getByRole("alert")).toContainText("отличаться");
  await expect(field(page, "Вариант 2")).toBeFocused();
  await field(page, "Вариант 2").fill("Джоуль");
  await btn(page, "Показ").click();
  await expect(page.getByRole("alert")).toContainText("Отметьте верный");
  await expect(field(page, "Верный ответ 1")).toBeFocused();
  await field(page, "Верный ответ 2").check();
  await btn(page, "Вариант").click();
  await field(page, "Вариант 3").fill("Ньютон");
  await field(page, "Разбор ответа").fill("Ватт измеряет мощность.");
  await btn(page, "Показ").click();
  await expect(page.locator(".answer-key")).toHaveCount(0);
  await expect(page.getByText("Ватт измеряет мощность.")).toHaveCount(0);
  await expect(btn(page, "Показать QR")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.locator(".slide-choice .choice-mark")).toHaveText([
    "A",
    "B",
    "C",
  ]);
  await expect(page.locator(".slide-choice > span:last-child")).toHaveText([
    "Ватт",
    "Джоуль",
    "Ньютон",
  ]);
  await expect(page.locator(".slide-paper .katex")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(field(page, "Верный ответ 2")).toBeChecked();
  const { file, body } = await backup(page);
  expect(file.suggestedFilename()).toBe("Сила и энергия.json");
  const data = JSON.parse(body);
  expect(Object.keys(data).sort()).toEqual(["deck", "version"]);
  expect(data.deck.slides.map((s: { kind: string }) => s.kind)).toEqual([
    "cover",
    "text",
  ]);
  expect(data.deck.slides[1].question).toBe("В чём измеряется энергия в СИ?");
  await create(page, "Другая лекция");
  await btn(page, "Материалы").click();
  const picker = page.getByRole("dialog").locator('input[type="file"]');
  await picker.setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{"),
  });
  await expect(page.getByRole("alert")).toContainText("Не удалось прочитать");
  await expect(page.locator(".studio-name")).toHaveValue("Другая лекция");
  await picker.setInputFiles(await file.path());
  await expect(field(page, "Название лекции")).toHaveValue("Сила и энергия");
  await expect(page.locator(".slide-mini")).toHaveCount(2);
  await btn(page, "Слайд 2. Упругая сила").click();
  await expect(field(page, "Верный ответ 2")).toBeChecked();
  await expect(field(page, "Разбор ответа")).toHaveValue(
    "Ватт измеряет мощность.",
  );
});

test("reorder, duplicate, delete, undo, redo and detach a copied slide", async ({
  page,
}) => {
  await page.goto("/#author");
  await btn(
    page,
    "Слайд 4. Как изменится период, если увеличить массу в четыре раза?",
  ).click();
  await btn(page, "Меню слайда 4").click();
  await btn(page, "Дублировать").click();
  await field(page, "Текст вопроса").fill("Копия");
  await field(page, "Вариант 1").fill("Ответ копии");
  await btn(page, "Меню слайда 5").click();
  await btn(page, "Переместить выше").click();
  await expect(btn(page, "Слайд 4. Копия")).toHaveAttribute(
    "aria-current",
    "true",
  );
  await page
    .locator(".slide-mini")
    .nth(3)
    .dragTo(page.locator(".slide-mini").first());
  await expect(btn(page, "Слайд 1. Копия")).toHaveAttribute(
    "aria-current",
    "true",
  );
  await btn(page, "Меню слайда 1").click();
  await btn(page, "Удалить слайд").click();
  await btn(page, "Отмена").click();
  await expect(field(page, "Текст вопроса")).toHaveValue("Копия");
  await btn(page, "Меню слайда 1").click();
  await btn(page, "Удалить слайд").click();
  await btn(page, "Удалить").click();
  await expect(page.locator(".slide-mini")).toHaveCount(4);
  await btn(page, "Отменить").click();
  await expect(field(page, "Вариант 1")).toHaveValue("Ответ копии");
  await btn(page, "Повторить").click();
  await page.locator(".slide-mini").last().click();
  await expect(field(page, "Вариант 1")).toHaveValue("Удвоится");
  await btn(page, "Удалить вариант 1").click();
  await expect(page.locator(".choice-mark :checked")).toHaveCount(0);
  await btn(page, "Отменить").click();
  await expect(field(page, "Верный ответ 1")).toBeChecked();
});

test("the model library keeps the user title and one set of initial parameters", async ({
  page,
}) => {
  await page.goto("/#author");
  await btn(page, "Опыт").click();
  await expect(field(page, "Поиск опыта")).toBeFocused();
  await btn(page, "На новый слайд").click();
  const cards = page.locator(".model-card");
  await expect(cards).toHaveCount(experiments.length);
  await field(page, "Поиск опыта").fill("нет такого опыта");
  await expect(cards).toHaveCount(0);
  await field(page, "Поиск опыта").fill("пружина");
  await cards.filter({ hasText: "Гармонический осциллятор" }).first().click();
  await field(page, "Заголовок слайда").fill("Пружина и период");
  const mass = page.getByRole("slider", { name: "Масса", exact: true });
  await mass.fill("4");
  await expect(page.locator(".slide-knobs")).toContainText("6,283 с");
  // WebKit used to alternate between two rounded sheet heights indefinitely.
  // A single visible frame is not enough to make this a stable click target.
  for (const height of [768, 800, 720]) {
    await page.setViewportSize({ width: 1280, height });
    await expect
      .poll(() =>
        btn(page, "Сменить опыт").evaluate(async (button) => {
          await document.fonts.ready;
          const positions = new Set<string>();
          for (let i = 0; i < 10; i++) {
            await new Promise(requestAnimationFrame);
            const r = button.getBoundingClientRect();
            positions.add([r.x, r.y, r.width, r.height].join(","));
          }
          return positions.size;
        }),
      )
      .toBe(1);
  }
  await btn(page, "Сменить опыт").click();
  await field(page, "Поиск опыта").fill("пружина");
  await cards.filter({ hasText: "Гармонический осциллятор" }).first().click();
  await expect(mass).toHaveValue("4");
  await expect(field(page, "Заголовок слайда")).toHaveValue("Пружина и период");
  await btn(page, "Показ").click();
  await mass.fill("1");
  await expect(page.locator(".slide-knobs")).toContainText("3,142 с");
  await btn(page, "Сбросить параметры").click();
  await expect(mass).toHaveValue("4");
  await mass.fill("2");
  await btn(page, "В редактор").click();
  await expect(mass).toHaveValue("4");
  await btn(page, "Сменить опыт").click();
  await cards
    .filter({ hasText: /Квантовый гармонический осциллятор/ })
    .first()
    .click();
  await expect(field(page, "Заголовок слайда")).toHaveValue("Пружина и период");
  await btn(page, "Отменить").click();
  await page.reload();
  await expect(mass).toHaveValue("4");
});

test("a coherent packet moves independently of the marker without overwriting the authored time", async ({
  page,
}) => {
  await page.goto("/#author");
  await btn(page, "Опыт").click();
  await btn(page, "На новый слайд").click();
  await page
    .locator(".model-card")
    .filter({ hasText: "Гармонический осциллятор · волновой пакет" })
    .click();
  const time = page.getByRole("slider", { name: "Время t / T" });
  const marker = page.getByRole("slider", { name: "Маркер графика" });
  const center = page.locator(".plot-wrap [data-position]");
  const reading = (name: string) =>
    page.locator(".slide-reading").filter({ hasText: name }).locator("b");
  await expect(reading("Импульс")).toHaveText("0");
  await time.fill("0.25");
  await expect(center).toHaveAttribute("data-position", "0");
  await expect(reading("Центр")).toHaveText("0");
  await expect(reading("Импульс")).toHaveText("-2");
  await btn(page, "Проверить движение").click();
  await expect(center).not.toHaveAttribute("data-position", "0");
  await expect(marker).toHaveValue("0");
  await expect(reading("Ширина")).toHaveText("0,707");
  await expect(reading("Энергия")).toHaveText("2,5");
  await btn(page, "Завершить просмотр движения").click();
  await expect(time).toHaveValue("0.25");
  await btn(page, "Показ").click();
  await btn(page, "Изменять время").click();
  await expect(time).not.toHaveValue("0.25");
  await btn(page, "Остановить эволюцию").click();
  await time.fill("0.5");
  await expect(center).toHaveAttribute("data-position", "-2");
  await expect(reading("Импульс")).toHaveText("0");
  await btn(page, "Сбросить параметры").click();
  await expect(time).toHaveValue("0.25");
  await btn(page, "В редактор").click();
  await btn(page, "Проверить движение").click();
  await expect(time).not.toHaveValue("0.25");
  await page.reload();
  await expect(time).toHaveValue("0.25");
  await expect(btn(page, "Проверить движение")).toBeVisible();
});

// Chromium can report an intersection ratio of 0.9999994 for a fully visible
// transformed control. Check its actual edges and what would receive a click.
function entireControlIsReachable(el: Element) {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  for (const selector of [".slide-paper", ".display-bounds", ".editor-stage"]) {
    const area = el.closest(selector)!.getBoundingClientRect();
    if (
      r.left < area.left ||
      r.right > area.right ||
      r.top < area.top ||
      r.bottom > area.bottom
    )
      return false;
  }
  const x = (r.left + r.right) / 2;
  const y = (r.top + r.bottom) / 2;
  return [
    [r.left + 1, y],
    [r.right - 1, y],
    [x, r.top + 1],
    [x, r.bottom - 1],
  ].every(([px, py]) => el.contains(document.elementFromPoint(px, py)));
}

test("important editor controls and the canvas fit small projectors, laptops and phones", async ({
  page,
}) => {
  await page.goto("/#author");
  await btn(page, "Слайд 3. Масса и период").click();
  for (const [width, height] of [
    [1366, 768],
    [1024, 640],
    [900, 750],
    [768, 1024],
    [390, 844],
    [375, 720],
    [320, 568],
  ]) {
    await test.step(width + "×" + height, async () => {
      await page.setViewportSize({ width, height });
      await expect(page.locator(".studio-stage")).toBeInViewport();
      await expect
        .poll(() =>
          page.locator(".studio-stage").evaluate((el) => el.clientHeight),
        )
        .toBeGreaterThan(240);
      for (const action of [
        "Сохранить",
        "Показ",
        "Вопрос с QR",
        "Вопрос без QR",
        "Разрешить наложение блоков",
        "Опыт",
        "Слайд",
        "Меню слайда 3",
        "Увеличить",
        "Уменьшить",
      ]) {
        await expect(btn(page, action)).toBeInViewport({ ratio: 0.9 });
      }
      await btn(page, "Меню слайда 3").click();
      for (const action of ["Дублировать", "Удалить слайд"])
        await expect(btn(page, action)).toBeInViewport({ ratio: 0.9 });
      await page.keyboard.press("Escape");
      if (width >= 1024) {
        for (const name of ["Пуск", "Сбросить параметры"]) {
          await expect
            .poll(() => btn(page, name).evaluate(entireControlIsReachable))
            .toBe(true);
        }
      }
      const overflow = await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll(
            ".studio,.studio-bar,.studio-tools,.studio-stage,.studio-bottom,.slide-plot",
          ),
        ]
          .filter((elem) => elem.scrollWidth > elem.clientWidth + 1)
          .map((el) => el.className),
      );
      expect(overflow).toEqual([]);
    });
  }
  await btn(page, "Вопрос с QR").click();
  await field(page, "Текст вопроса").fill("Экран телефона");
  await field(page, "Вариант 1").fill("A");
  await field(page, "Вариант 2").fill("Б");
  await field(page, "Верный ответ 2").check();
  await btn(page, "Показ").click();
  await expect(page.locator(".slide-choice .choice-mark")).toHaveText([
    "A",
    "B",
  ]);
  await expect(page.locator(".slide-choice > span:last-child")).toHaveText([
    "A",
    "Б",
  ]);
  await expect(page.locator(".answer-key")).toHaveCount(0);
  await expect(btn(page, "Показать QR")).toBeInViewport();
  await expect(btn(page, "Вход по личным кодам")).toBeInViewport();
});

test("local writes from simultaneous tabs fork, without losing the first variant", async ({
  page,
  context,
}) => {
  await page.goto("/#author");
  await field(page, "Название лекции").fill("Общая");
  const second = await context.newPage();
  await localRole(second);
  await second.goto("/#author");
  await expect(field(second, "Название лекции")).toHaveValue("Общая");
  await field(page, "Название лекции").fill("Первая вкладка");
  await field(second, "Название лекции").fill("Вторая вкладка");
  await page.reload();
  await second.reload();
  await expect(field(page, "Название лекции")).toHaveValue("Первая вкладка");
  await expect(field(second, "Название лекции")).toHaveValue("Вторая вкладка");
  await btn(page, "Материалы").click();
  await expect(page.getByRole("dialog").locator(".studio-item")).toHaveCount(2);
});

test("a full local store visibly warns and offers an exact JSON fallback", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name.includes("wave2d.slides.v1."))
        throw new DOMException("full", "QuotaExceededError");
      original.call(this, name, value);
    };
  });
  await page.goto("/#author");
  await field(page, "Название лекции").fill("Не потерять");
  await expect(page.getByRole("alert")).toContainText("не записан");
  await expect(page.locator(".studio-state")).toHaveText("Не сохранено");
  const file = page.waitForEvent("download");
  await page
    .getByRole("alert")
    .getByRole("button", { name: "Скачать копию" })
    .click();
  const data = JSON.parse(await readFile(await (await file).path(), "utf8"));
  expect(data.deck.title).toBe("Не потерять");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("link", { name: "К курсу" }).click();
  await expect(page).toHaveURL(/#author$/);
  await expect(field(page, "Название лекции")).toHaveValue("Не потерять");
});

test("a v1 session draft imports into separate slide decks, old published URLs still work", async ({
  page,
}) => {
  await page.addInitScript(
    (raw) => sessionStorage.setItem("wave2d.teacher.draft.v1", raw),
    sample,
  );
  await page.route("**/api/slides/editor-legacy", (route) =>
    route.fulfill({ contentType: "application/json", body: sample }),
  );
  await page.goto("/#author");
  await btn(page, "Материалы").click();
  await btn(page, "Импортировать старый черновик").click();
  await expect(page.locator(".slide-mini")).toHaveCount(3);
  await expect(
    page.locator(".slide-paper .markdown-with-math .katex").first(),
  ).toBeVisible();
  await btn(page, "Материалы").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Единицы энергии/ })
    .click();
  await expect(field(page, "Верный ответ 2")).toBeChecked();
  await page.goto("/#teacher");
  await page.getByRole("link", { name: /Единицы энергии/ }).click();
  await expect(page).toHaveURL(/#teacher\/energy$/);
  await page.getByLabel("Джоуль").check();
  await btn(page, "Проверить ответы").click();
  await expect(page.getByText("Верно 1 из 1")).toBeVisible();
  await expect(page.getByText("Ватт измеряет мощность.")).toBeVisible();
  await page.goto("/#practice");
  await expect(page.locator('a[href="#teacher/energy"]')).toHaveCount(0);
});

test("slow publications never move a course link after the student starts scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 650 });
  for (const listing of ["practice", "course"]) {
    let resume!: () => void;
    const waiting = new Promise<void>((resolve) => (resume = resolve));
    await page.route(
      "**/api/slides/public",
      async (route) => {
        await waiting;
        await route.fulfill({
          json: [
            {
              id: "old",
              title: "Семинар",
              count: 6,
              questions: listing === "practice" ? 3 : 0,
              kind: listing === "practice" ? "test" : "lecture",
              published: 1,
              revision: 1,
            },
          ],
        });
      },
      { times: 1 },
    );
    const requested = page.waitForRequest("**/api/slides/public");
    await page.goto("/#" + listing);
    await requested;
    await page.evaluate(() => document.fonts.ready);
    const target = page
      .locator(
        listing === "practice"
          ? 'a[href="#practice/selector"]'
          : ".course-tile",
      )
      .first();
    await target.scrollIntoViewIfNeeded();
    const top = async () =>
      target.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const before = await top();
    resume();
    const card = page.getByRole("link", { name: /Семинар/ });
    await expect(card).toBeVisible();
    expect(await top()).toBeCloseTo(before, 0);
    await card.scrollIntoViewIfNeeded();
    await expect(card).toBeInViewport();
    await expect(card).toHaveAttribute(
      "href",
      listing === "practice" ? "#deck/old" : "#plan/old",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  }
});
test("bad teacher file leaves built-in lessons available", async ({ page }) => {
  await page.route("**/api/slides/editor-legacy", (route) =>
    route.fulfill({ body: "bad" }),
  );
  await page.goto("/#teacher");
  await expect(page.getByRole("alert")).toContainText("синтаксис");
  await page.goto("/#program");
  await expect(page.locator(".course-materials .lectures")).toHaveCount(16);
});
