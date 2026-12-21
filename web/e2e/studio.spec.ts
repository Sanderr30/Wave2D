import { localRole } from "../tests/localRole";
test.beforeEach(async ({ page }) => localRole(page, "admin"));
import { test, expect, type Page, type Locator } from "@playwright/test";

const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const step = (page: Page, id: number) =>
  expect(page.locator(".slide-counter")).toHaveText(
    new RegExp("^" + (id + 1) + " /"),
  );

async function drag(
  page: Page,
  handle: Locator,
  dx: number,
  dy: number,
  cancel = false,
) {
  await expect(handle).toBeVisible();
  await handle.scrollIntoViewIfNeeded();
  const r = (await handle.boundingBox())!;
  const x = r.x + r.width / 2,
    y = r.y + r.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  if (cancel) await page.keyboard.press("Escape");
  await page.mouse.up();
}
test("a real drag, resize, keyboard adjustment and undo survive reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 840 });
  await page.goto("/#author");
  const title = field(page, "Заголовок слайда");
  const block = page.locator("[data-block=title]");
  const move = btn(page, "Переместить · Заголовок слайда");
  const size = btn(page, "Изменить ширину · Заголовок слайда");
  await btn(page, "Масштаб 100%").click();
  await title.click();
  const subtitle = field(page, "Текст слайда");
  const panel = page.getByRole("group", { name: /^Действия ·/ });
  await subtitle.hover();
  await expect(panel).toHaveCount(1);
  await expect(move).toBeVisible();
  await subtitle.click();
  await expect(panel).toHaveCount(1);
  await expect(move).toBeHidden();
  const line = (await subtitle.boundingBox())!;
  expect((await panel.boundingBox())!.y).toBeGreaterThanOrEqual(
    line.y + line.height,
  );
  await title.click();
  const before = (await block.boundingBox())!;
  await drag(page, size, -160, 0);
  await expect(title).not.toBeFocused();
  await expect(btn(page, "Авторасстановка")).toBeVisible();
  const after = (await block.boundingBox())!;
  expect(Math.abs(after.width - before.width + 160)).toBeLessThan(3);
  await title.click();
  await drag(page, move, 80, -60);
  const moved = (await block.boundingBox())!;
  expect(Math.abs(moved.x - after.x - 80)).toBeLessThan(3);
  expect(Math.abs(moved.y - after.y + 60)).toBeLessThan(3);
  await move.press("Shift+ArrowLeft");
  expect(Math.abs((await block.boundingBox())!.x - moved.x + 10)).toBeLessThan(
    2,
  );
  const box = () =>
    block.evaluate((el: HTMLElement) => [
      el.style.left,
      el.style.top,
      el.style.width,
    ]);
  const saved = await box();
  await drag(page, move, -100, 24, true);
  expect(await box()).toEqual(saved);
  await page.reload();
  await expect(title).toBeVisible();
  expect(await box()).toEqual(saved);
  await title.click();
  await btn(page, "Удалить блок · Заголовок слайда").click();
  await expect(title).toHaveCount(0);
  await btn(page, "Отменить").click();
  await expect(title).toBeVisible();
  expect(await box()).toEqual(saved);
  await btn(page, "Авторасстановка").click();
  await expect(page.locator(".arranged")).toHaveCount(0);
  await btn(page, "Текст").click();
  const extra = field(page, "Текст · блок 1");
  await expect(extra).toBeFocused();
  await extra.fill("Дополнение");
  await btn(page, "Переместить · Текст · блок 1").press("Delete");
  await expect(extra).toHaveCount(0);
  await btn(page, "Отменить").click();
  await expect(extra).toHaveValue("Дополнение");
  await btn(page, "Показ").click();
  await expect(page.getByText("Дополнение", { exact: true })).toBeVisible();
});

test("wheel pages at fit, ctrl-wheel zooms, enlarged sheets scroll and pan without changing slides", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1260, height: 768 });
  await page.goto("/#author");
  const stage = page.locator(".editor-stage");
  const scale = btn(page, "Масштаб 100%");
  await btn(page, "Вписать в окно").click();
  await expect(stage).toBeVisible();
  await stage.hover({ position: { x: 12, y: 18 } });
  await page.mouse.wheel(0, 200);
  await expect(field(page, "Заголовок слайда")).toHaveValue("Период колебаний");
  await scale.click();
  await expect(scale).toHaveText("100%");
  await stage.hover();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -200);
  await page.keyboard.up("Control");
  await expect(scale).toHaveText("223%");
  const pos = () =>
    stage.evaluate((el) => ({ x: el.scrollLeft, y: el.scrollTop }));
  const first = await pos();
  await page.mouse.wheel(0, 150);
  await expect.poll(async () => (await pos()).y).toBeGreaterThan(first.y);
  const before = await pos();
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(900, 480, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await expect.poll(async () => (await pos()).x).toBeLessThan(before.x);
  await expect(field(page, "Заголовок слайда")).toHaveValue("Период колебаний");
  await btn(page, "Вписать в окно").click();
  await expect
    .poll(() =>
      stage.evaluate((el) =>
        Math.max(
          el.scrollHeight - el.clientHeight,
          el.scrollWidth - el.clientWidth,
        ),
      ),
    )
    .toBeLessThan(3);
  await stage.focus();
  await page.keyboard.press("PageUp");
  await expect(field(page, "Заголовок слайда")).toHaveValue(
    "Гармонические колебания",
  );
});

test("the model picker never covers the first parameter, even after narrowing a placed experiment", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1220, height: 726 });
  await page.goto("/#author?template=lecture/15");
  await page
    .getByRole("button", { name: /^Слайд 19\. Гармонический осциллятор/ })
    .click();
  const model = page.locator(".slide-model");
  const change = btn(page, "Сменить опыт");
  const knobs = model.locator(".slide-knobs");
  const check = async () => {
    await expect(change).toBeVisible();
    await expect
      .poll(async () => {
        const a = (await change.boundingBox())!;
        const b = (await knobs.boundingBox())!;
        return a.x + a.width <= b.x || a.y + a.height <= b.y;
      })
      .toBe(true);
    await expect
      .poll(() => model.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThan(3);
  };
  await check();
  await btn(page, "Масштаб 100%").click();
  await model.hover();
  const resize = btn(page, "Изменить ширину · Опыт");
  await expect
    .poll(() =>
      resize.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return (
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e
        );
      }),
    )
    .toBe(true);
  await drag(page, resize, -480, 0);
  await expect(btn(page, "Авторасстановка")).toBeVisible();
  await check();
  await expect
    .poll(async () => {
      const graph = (await model.locator(".slide-plot").boundingBox())!;
      return (await knobs.boundingBox())!.y >= graph.y + graph.height - 1;
    })
    .toBe(true);
  await page.reload();
  await expect(btn(page, "Авторасстановка")).toBeVisible();
  await check();
  await page.setViewportSize({ width: 390, height: 780 });
  await check();
  await change.click();
  await expect(
    page.getByRole("searchbox", { name: "Поиск опыта" }),
  ).toBeFocused();
});

test("question formulas render in preview, bad input blocks projection but persists in the draft", async ({
  page,
}) => {
  await page.goto("/#author?template=practice/polarizers");
  const title = field(page, "Текст вопроса");
  const choice = field(page, "Вариант 1");
  await title.fill("Найдите $T$");
  await choice.fill(String.raw`$2\pi\sqrt{m/k$`);
  await expect(btn(page, "Показать QR")).toHaveCount(0);
  await btn(page, "Показ").click();
  await expect(page.getByRole("alert")).toContainText(
    "Слайд 1. Проверьте формулу",
  );
  await expect(choice).toBeFocused();
  await page.reload();
  await expect(choice).toHaveValue(String.raw`$2\pi\sqrt{m/k$`);
  await choice.fill(String.raw`$2\pi\sqrt{m/k}$`);
  await field(page, "Разбор ответа").fill("Получаем $T = 2$ с");
  await btn(page, "Разбор в конце").click();
  await btn(page, "После каждого ответа").click();
  await btn(page, "Показ").click();
  await expect(page.locator("h1 .katex")).toHaveCount(1);
  await expect(page.locator(".slide-choices .katex")).toHaveCount(1);
  await page.getByRole("radio").first().check();
  await btn(page, "Проверить ответ").click();
  await expect(page.locator(".slide-result .katex")).toHaveCount(1);
  await expect(page.locator(".katex-error")).toHaveCount(0);
});

test("mobile probability controls stay clear of both the graph legend and transport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/#show/14/7");
  const transport = page.locator(".embedded-quantum .lecture-footer");
  const controls = page.locator(".probability-controls");
  const legend = page.locator(".visual-caption");
  await expect(controls).toBeVisible();
  await expect(legend).toBeVisible();
  for (const width of [320, 360, 400, 768, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    await expect
      .poll(
        async () => {
          const r = (await controls.boundingBox())!;
          const a = (await legend.boundingBox())!;
          const b = (await transport.boundingBox())!;
          return (
            r.y >= a.y + a.height - 1 &&
            (r.y + r.height <= b.y + 1 || r.x >= b.x + b.width - 1)
          );
        },
        { message: String(width) },
      )
      .toBe(true);
  }
});

test("tablet menu, keyword-only search and going back leave no stale AI results", async ({
  page,
}) => {
  let aiCalls = 0;
  await page.route("**/api/study/status", (route) =>
    route.fulfill({ json: { available: true, searchAvailable: true } }),
  );
  await page.route("**/api/study/search", async (route) => {
    aiCalls++;
    await route.fulfill({
      json: {
        results: [
          {
            href: "#lecture/12",
            title: "Из ответа сервиса",
            label: "Тема 12",
            text: "Подборка по смыслу",
          },
        ],
      },
    });
  });
  await page.setViewportSize({ width: 820, height: 768 });
  await page.goto("/#course");
  const toggle = btn(page, "Открыть меню");
  await expect(page.locator(".platform-body")).toHaveCSS("margin-left", "0px");
  await toggle.click();
  await expect(btn(page, "Закрыть меню")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await toggle.click();
  await btn(page, "Найти в курсе").click();
  const search = field(page, "Поиск по материалам курса");
  await expect(search).toBeFocused();
  await search.fill("шредингер уравнение");
  const result = page.locator(".reference-list article h2 a").first();
  await expect(result).toBeVisible();
  await expect(
    page.locator(".reference-list article .topic-label").first(),
  ).toContainText("14. Уравнение Шрёдингера");
  await expect(btn(page, "Найти по смыслу")).toHaveCount(0);
  await expect(btn(page, "Обсудить с ИИ")).toHaveCount(0);
  await search.press("Enter");
  expect(aiCalls).toBe(0);
  await result.click();
  await expect(page).toHaveURL(/#lecture\/14\?section=0$/);
  const heading = page.locator("#section-0 h2");
  await expect(heading).toBeInViewport({ ratio: 0.95 });
  await expect(heading).toBeFocused();
  await page.goBack();
  await expect(search).toHaveValue("шредингер уравнение");
  await btn(page, "ИИ-поиск").click();
  await expect(result).toHaveCount(0);
  expect(aiCalls).toBe(0);
  await btn(page, "Найти по смыслу").click();
  await expect(result).toHaveText("Из ответа сервиса");
  expect(aiCalls).toBe(1);
  await btn(page, "По словам").click();
  await expect(result).not.toHaveText("Из ответа сервиса");
  await expect(btn(page, "Обсудить с ИИ")).toHaveCount(0);
  await btn(page, "Очистить поиск").click();
  await expect(search).toBeFocused();
  await expect(result).toHaveCount(0);
});

test("keyword filters ignore word order and spelling with е or ё across the catalog", async ({
  page,
}) => {
  await page.goto("/#author?new=lecture");
  await btn(page, "Общая физика").click();
  const search = page.getByRole("searchbox", { name: "Поиск шаблонов" });
  for (const phrase of ["шредингер уравнение", "Шрёдингер"]) {
    await search.fill(phrase);
    await expect(page.locator(".template-deck")).toHaveCount(1);
    await expect(page.locator(".template-deck")).toContainText(
      "Уравнение Шрёдингера",
    );
  }
  await btn(page, "Закрыть").click();
  await page.goto("/#lab");
  await page
    .getByRole("searchbox", { name: "Найти эксперимент" })
    .fill("туннелирование барьер");
  await expect(page.locator('a[href="#lab/tunnel"]')).toBeVisible();
});

test("refresh in teacher preview never shows the answer key, even if the device copy is missing", async ({
  page,
}) => {
  await page.goto("/#author?template=practice/polarizers");
  await btn(page, "Показ").click();
  await btn(page, "Далее").click();
  await step(page, 1);
  // Simulate Firefox's new navigation on reload, without history state.
  await expect(page).toHaveURL(/#author\?projector=/);
  await page.evaluate(() => history.replaceState(null, ""));
  await page.reload();
  await step(page, 1);
  await expect(page.locator(".editable,.answer-key")).toHaveCount(0);
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await expect(page.locator(".projection-fallback")).toBeVisible();
  await expect(page.locator(".editable,.answer-key")).toHaveCount(0);
  await btn(page, "В редактор").click();
  await expect(page).toHaveURL(/#author$/);
  await expect(page.locator(".editable")).toBeVisible();
  await page.reload();
  await expect(page.locator(".editable")).toBeVisible();
});

test("QR validation opens the offending slide and focuses its Markdown or missing option on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 350, height: 690 });
  await page.goto("/#author?new=1");
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Название лекции").fill("Период малых колебаний");
  await btn(page, "Создать").click();
  const text = field(page, "Текст слайда");
  const bad = String.raw`Период $T=\frac{2\pi}{\omega$`;
  await text.fill(bad);
  await btn(page, "Вопрос с QR").click();
  await expect(btn(page, "Показать QR")).toHaveCount(0);
  await btn(page, "Показ").click();
  await expect(page.getByRole("alert")).toContainText(
    "Слайд 1. Проверьте формулу",
  );
  await expect(text).toBeFocused();
  await expect(text).toHaveValue(bad);
  await text.fill(String.raw`Период $T=\frac{2\pi}{\omega}$`);
  const question = field(page, "Текст вопроса");
  await question.fill("Период");
  const singleLine = (await question.boundingBox())!;
  await question.fill("Что станет с периодом при увеличении частоты вдвое?");
  await expect(question).toBeFocused();
  const move = btn(page, "Переместить · Текст вопроса");
  await expect(move).toBeInViewport({ ratio: 0.95 });
  const toolbar = (await move.boundingBox())!;
  const textBox = (await question.boundingBox())!;
  expect(textBox.height).toBeGreaterThan(singleLine.height);
  expect(Math.abs(textBox.y - singleLine.y)).toBeLessThan(1);
  expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(textBox.y);
  const resize = btn(page, "Изменить ширину · Текст вопроса");
  await expect(resize).toBeInViewport({ ratio: 0.95 });
  const edge = (await resize.boundingBox())!;
  expect(
    Math.abs(edge.x + edge.width / 2 - textBox.x - textBox.width),
  ).toBeLessThan(4);
  await field(page, "Вариант 1").fill("Уменьшится вдвое");
  await btn(page, "Опубликовать").click();
  await modal
    .getByRole("button", { name: "Опубликовать", exact: true })
    .click();
  await expect(modal).toHaveCount(0);
  await expect(field(page, "Вариант 2")).toBeFocused();
  await expect(field(page, "Вариант 2")).toBeInViewport();
  await expect(page.getByRole("alert")).toContainText("Заполните все варианты");
  await expect(btn(page, "Скачать копию")).toHaveCount(0);
});

test("opening successive template links keeps earlier edits and never clones on reload", async ({
  page,
}) => {
  const name = field(page, "Название лекции");
  await page.goto("/#author?template=lecture/2");
  await expect(name).toHaveValue("Поток и циркуляция магнитного поля");
  await name.fill("Мой конспект о потоке");
  await page.goto("/#author?template=practice/polarizers");
  await expect(field(page, "Название теста")).toHaveValue("Третий поляризатор");
  await field(page, "Название теста").fill("Черновик о свете");
  await page.goto("/#author?template=practice/polarizers");
  await expect(field(page, "Название теста")).toHaveValue("Третий поляризатор");
  await expect(page).toHaveURL(/#author$/);
  await page.reload();
  await btn(page, "Материалы").click();
  const local = page
    .locator(".studio-lists section")
    .first()
    .locator(".studio-item");
  await expect(local).toHaveCount(3);
  await local.filter({ hasText: "Мой конспект о потоке" }).click();
  await expect(name).toHaveValue("Мой конспект о потоке");
});

test("rapid input survives editing, switching and reload on a quiz with a model", async ({
  page,
}) => {
  await page.goto("/#author?template=practice/polarizers");
  await btn(page, "Опыт").click();
  await page
    .locator(".model-card")
    .filter({ hasText: "Гармонический осциллятор" })
    .first()
    .click();
  const header = page.locator(".slide-mini").first().locator(".studio-thumb b");
  await expect
    .poll(() =>
      header.evaluate(
        (el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
      ),
    )
    .toBeGreaterThanOrEqual(0.9);
  await page.locator(".slide-mini").nth(1).click();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const rapid = "1234567890".repeat(7);
  const russian = "Влияет ли на период малых колебаний начальное смещение?";
  const fields = [
    "Название теста",
    "Текст вопроса",
    "Вариант 2",
    "Разбор ответа",
  ];
  for (const [i, name] of fields.entries()) {
    const input = field(page, name);
    await input.clear();
    await input.pressSequentially(rapid);
    await expect(input).toHaveValue(rapid);
    await input.clear();
    await input.pressSequentially(russian + i);
    await expect(input).toHaveValue(russian + i);
  }
  // Input methods, including accessibility keyboards, can deliver a burst in
  // one browser task. Separate Playwright keystrokes leave time for effects.
  const text = rapid.repeat(4);
  const prompt = field(page, "Текст вопроса");
  await prompt.clear();
  await prompt.evaluate((el, text) => {
    const area = el as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )!.set!;
    for (const c of text) {
      setter.call(area, area.value + c);
      area.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          data: c,
          inputType: "insertText",
        }),
      );
    }
  }, text);
  await expect(prompt).toHaveValue(text);
  await page.reload();
  for (const [i, name] of fields.entries())
    await expect(field(page, name)).toHaveValue(i === 1 ? text : russian + i);
  expect(errors).toEqual([]);
});

test("deletion asks first, protects the current file and refuses to discard edits in another tab", async ({
  page,
  context,
}) => {
  await page.goto("/#author?template=lecture/2");
  const first = "Разбор индукции";
  const current = "Тест о свете";
  await field(page, "Название лекции").fill(first);
  await expect(page).toHaveURL(/#author$/);
  const other = await context.newPage();
  await localRole(other);
  await other.goto("/#author");
  await expect(field(other, "Название лекции")).toHaveValue(first);
  await page.goto("/#author?template=practice/polarizers");
  await field(page, "Название теста").fill(current);
  await btn(page, "Материалы").click();
  const remove = (title: string) =>
    btn(page, "Удалить локальную копию «" + title + "»");
  await expect(remove(current)).toHaveCount(0);
  await remove(first).click();
  const confirm = btn(page, "Удалить с устройства");
  await expect(confirm).toBeVisible();
  await btn(page, "Отмена").click();
  await expect(remove(first)).toBeVisible();
  await remove(first).click();
  const corrected = first + " с иллюстрациями";
  await field(other, "Название лекции").fill(corrected);
  await confirm.click();
  await expect(
    page.getByText(/Копия изменилась в другой вкладке/),
  ).toBeVisible();
  await expect(remove(corrected)).toBeVisible();
  await other.reload();
  await expect(field(other, "Название лекции")).toHaveValue(corrected);
  await other.close();
  await remove(corrected).click();
  await confirm.click();
  await expect(remove(corrected)).toHaveCount(0);
  await page
    .getByRole("dialog")
    .locator(".studio-item")
    .filter({ hasText: current })
    .first()
    .click();
  await expect(field(page, "Название теста")).toHaveValue(current);
  await page.reload();
  await btn(page, "Материалы").click();
  const files = page.locator(".saved-draft");
  await expect(files).toHaveCount(1);
  await expect(files.first()).toContainText(current);
});

test("mobile author changes course and kind in-place and reviews a model quiz before grading", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 686 });
  await page.goto("/#author?new=lecture");
  const popup = page.getByRole("dialog").first();
  await expect(
    popup.getByRole("heading", { name: "Новая лекция" }),
  ).toBeVisible();
  await page.goto("/#author?new=test&course=wave2d-atomic");
  await expect(
    popup.getByRole("heading", { name: "Новый тест" }),
  ).toBeVisible();
  await expect(popup.getByRole("combobox", { name: "Курс" })).toHaveValue(
    "wave2d-atomic",
  );
  await popup
    .locator(".template-deck")
    .filter({ hasText: "Третий поляризатор" })
    .click();
  await expect(field(page, "Название теста")).toHaveValue("Третий поляризатор");
  await btn(page, "Опыт").click();
  await page.getByRole("searchbox", { name: "Поиск опыта" }).fill("пружина");
  await page.getByRole("button", { name: /Гармонический осциллятор/ }).click();
  const thumb = page.locator(".slide-mini").first();
  await expect(thumb.locator(".studio-curve")).toBeVisible();
  await expect(thumb.locator(".studio-thumb b")).toBeVisible();
  await btn(page, "Разбор в конце").click();
  await btn(page, "После завершения теста").click();
  await btn(page, "Показ").click();
  await expect(btn(page, "Показать QR")).toHaveCount(0);
  await expect(btn(page, "Вход по личным кодам")).toHaveCount(0);
  await expect(page.locator(".studio-bar")).toBeVisible();
  expect(
    await page
      .locator(".studio-bar")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await btn(page, "Далее").click();
  await btn(page, "Далее").click();
  await expect(btn(page, "Завершить тест")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".test-results")).toHaveCount(0);
  await expect(btn(page, "Показать QR")).toHaveCount(0);
  await expect(btn(page, "Проверить ответы")).toHaveCount(0);
  await btn(page, "К пропущенному вопросу").click();
  await step(page, 0);
  await expect(btn(page, "Показать QR")).toHaveCount(0);
  await expect(page.getByRole("radio").first()).toBeVisible();
});

test("edge and corner grips at 120% resize the frame without moving the far side", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1690, height: 1040 });
  await page.goto("/#author");
  const title = field(page, "Заголовок слайда");
  const block = page.locator("[data-block=title]");
  const rect = async () => (await block.boundingBox())!;
  const grip = (name: string) => btn(page, name + " · Заголовок слайда");
  await btn(page, "Масштаб 100%").click();
  await btn(page, "Увеличить").click();
  await title.click();
  await expect(btn(page, "Масштаб 100%")).toHaveText("120%");
  await expect(block.locator(".block-edge")).toHaveCount(8);
  const a = await rect();
  await drag(page, grip("Левая граница"), 216, 0);
  const b = await rect();
  expect(Math.abs(b.width - a.width + 216)).toBeLessThan(3);
  expect(Math.abs(b.x + b.width - a.x - a.width)).toBeLessThan(3);
  await drag(page, grip("Верхняя граница"), 0, -48);
  const c = await rect();
  expect(Math.abs(c.height - b.height - 48)).toBeLessThan(3);
  expect(Math.abs(c.y + c.height - b.y - b.height)).toBeLessThan(3);
  await drag(page, grip("Нижняя граница"), 0, 24);
  const d = await rect();
  expect(Math.abs(d.height - c.height - 24)).toBeLessThan(3);
  expect(Math.abs(c.y - d.y)).toBeLessThan(3);
  await drag(page, grip("Верхний левый угол"), 24, 24, true);
  expect(await rect()).toEqual(d);
  await title.click();
  await drag(page, grip("Верхний левый угол"), 24, 24);
  const e = await rect();
  expect(Math.abs(d.height - e.height - 24)).toBeLessThan(3);
  expect(Math.abs(d.width - e.width - 24)).toBeLessThan(3);
  const layout = () =>
    block.evaluate((el: HTMLElement) => [
      el.style.top,
      el.style.left,
      el.style.width,
      el.style.minHeight,
    ]);
  const saved = await layout();
  await page.reload();
  await expect(title).toBeVisible();
  expect(await layout()).toEqual(saved);
});

test("tools stay on the slide and narrow questions reflow on phones without rewriting desktop geometry", async ({
  page,
}) => {
  const desktop = { width: 1280, height: 740 };
  await page.setViewportSize(desktop);
  await page.goto("/#author?template=practice/polarizers");
  await page.locator(".slide-mini").nth(1).click();
  await btn(page, "Опыт").click();
  await page.locator(".model-card").first().click();
  const question = field(page, "Текст вопроса");
  const tool = btn(page, "Переместить · Текст вопроса");
  const checkToolbar = async () => {
    await question.click();
    await expect(tool).toBeInViewport({ ratio: 0.99 });
    await expect
      .poll(async () => {
        const area = (await page.locator(".display-bounds").boundingBox())!;
        const frame = (await page.locator(".editor-stage").boundingBox())!;
        const r = (await tool.boundingBox())!;
        return (
          r.width >= 27 &&
          r.height >= 26 &&
          r.y >= Math.max(area.y, frame.y) &&
          r.y + r.height <=
            Math.min(area.y + area.height, frame.y + frame.height)
        );
      })
      .toBe(true);
  };
  await checkToolbar();
  const answers = page.locator("[data-block=answers]");
  const model = page.locator("[data-block=model]");
  await field(page, "Вариант 2").click();
  // Answer wrapping can change the sheet height and trigger a refit.
  const geometry = () =>
    answers.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const slide = el.parentElement!.getBoundingClientRect();
      return {
        screenWidth: box.width,
        width: (1000 * box.width) / slide.width,
        right: (1000 * (box.right - slide.left)) / slide.width,
      };
    });
  const original = await geometry();
  const grip = btn(page, "Левая граница · Варианты ответа");
  await drag(page, grip, original.screenWidth - 35, 0);
  const narrow = await geometry();
  expect(narrow.width).toBeLessThan(original.width - 50);
  expect(Math.abs(narrow.right - original.right)).toBeLessThan(3);
  const widths = async () =>
    Promise.all(
      [model, answers].map((block) =>
        block.evaluate((el: HTMLElement) => [
          el.style.left,
          el.style.width,
          el.style.top,
        ]),
      ),
    );
  const saved = await widths();
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await field(page, "Вариант 2").click();
    await expect
      .poll(async () => {
        const a = (await answers.boundingBox())!;
        const b = (await model.boundingBox())!;
        return (
          [a, b].every(
            (r) => r.width >= 219 && r.x >= 0 && r.x + r.width <= width,
          ) &&
          (a.y + a.height <= b.y || b.y + b.height <= a.y)
        );
      })
      .toBe(true);
    for (const block of [model, answers]) {
      // The resize grips extend 5 px outside the frame by design.
      await expect
        .poll(() =>
          block.evaluate((el) =>
            Math.max(
              ...Array.from(
                el.querySelectorAll(
                  ":scope > :not(.block-actions, .block-handle)",
                ),
                (c) => c.scrollWidth - c.clientWidth,
              ),
            ),
          ),
        )
        .toBeLessThan(3);
    }
    await expect(btn(page, "Удалить блок · Варианты ответа")).toBeInViewport();
    await page.reload();
    await expect
      .poll(async () => (await answers.boundingBox())?.width ?? 0)
      .toBeGreaterThanOrEqual(219);
  }
  await page.setViewportSize(desktop);
  await expect.poll(widths).toEqual(saved);
  await page.reload();
  await expect(question).toBeVisible();
  await expect.poll(widths).toEqual(saved);
  await checkToolbar();
});

test("overlap is opt-in per slide and persists in projection", async ({ page }) => {
  await page.goto("/#author");
  const toggle = btn(page, "Разрешить наложение блоков");
  const title = page.locator("[data-block=title]");
  const text = page.locator("[data-block=text]");
  const overlap = async () => {
    const a = (await title.boundingBox())!;
    const b = (await text.boundingBox())!;
    return Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  };
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await field(page, "Заголовок слайда").click();
  const dy = (await text.boundingBox())!.y - (await title.boundingBox())!.y;
  await drag(page, btn(page, "Переместить · Заголовок слайда"), 0, dy);
  await expect.poll(overlap).toBeGreaterThan(5);
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect.poll(overlap).toBeGreaterThan(5);
  await btn(page, "Показ").click();
  await expect.poll(overlap).toBeGreaterThan(5);
  await btn(page, "В редактор").click();
  await toggle.click();
  await expect.poll(overlap).toBeLessThanOrEqual(0);
  await btn(page, "Отменить").click();
  await expect.poll(overlap).toBeGreaterThan(5);
  await page.locator(".slide-mini").nth(1).click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.locator(".slide-mini").first().click();
  await btn(page, "Авторасстановка").click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect.poll(overlap).toBeLessThanOrEqual(0);
});
