import { test, expect, type Page, type Locator } from "@playwright/test";

const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const picker = (page: Page) =>
  page.getByRole("combobox", { name: "Этап лекции" });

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
  const before = (await block.boundingBox())!;
  await drag(page, size, -160, 0);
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
  await drag(page, btn(page, "Изменить ширину · Опыт"), -480, 0);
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
  await btn(page, "Показать QR").click();
  await expect(page.getByRole("alert")).toContainText(
    "Слайд 1. Проверьте формулу",
  );
  await expect(choice).toBeFocused();
  await page.reload();
  await expect(choice).toHaveValue(String.raw`$2\pi\sqrt{m/k$`);
  await choice.fill(String.raw`$2\pi\sqrt{m/k}$`);
  await field(page, "Разбор ответа").fill("Получаем $T = 2$ с");
  await page.getByLabel("Разбор самопроверки").selectOption("each");
  await btn(page, "Показ").click();
  await expect(page.locator("h1 .katex")).toHaveCount(1);
  await expect(page.locator(".slide-choices .katex")).toHaveCount(1);
  await page.getByRole("radio").first().check();
  await btn(page, "Проверить ответ").click();
  await expect(page.locator(".slide-result .katex")).toHaveCount(1);
  await expect(page.locator(".katex-error")).toHaveCount(0);
});

for (const mode of ["each", "end"])
  test(
    "self-check with skipped pages, reload, review and retry in " +
      mode +
      " mode",
    async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 720 });
      await page.goto("/#practice/polarizers");
      const select = page.getByRole("combobox", {
        name: "Когда показывать разбор",
      });
      await select.selectOption(mode);
      await picker(page).selectOption("2");
      await page.getByRole("radio", { name: "Ноль", exact: true }).check();
      if (mode === "each") await btn(page, "Проверить ответ").click();
      await btn(page, "К пропущенному вопросу").click();
      await expect(picker(page)).toHaveValue("0");
      await page
        .getByRole("radio", { name: "Да, I / I₀ = 1/8", exact: true })
        .check();
      if (mode === "each") await btn(page, "Проверить ответ").click();
      await btn(page, "Далее").click();
      await page.reload();
      await expect(picker(page)).toHaveValue("1");
      await expect(select).toHaveValue(mode);
      await page.getByRole("radio", { name: "I₀/2", exact: true }).check();
      if (mode === "each") {
        await btn(page, "Проверить ответ").click();
        await btn(page, "Итоги").click();
      } else await btn(page, "Проверить ответы").click();
      await expect(page.locator(".review-row.right")).toHaveCount(3);
      await page.reload();
      await expect(page.locator(".review-row.right")).toHaveCount(3);
      await page.locator(".review-row").last().click();
      await expect(picker(page)).toHaveValue("2");
      await expect(
        page.getByRole("radio", { name: "Ноль", exact: true }),
      ).toBeChecked();
      await btn(page, "Итоги").click();
      await btn(page, "Пройти ещё раз").click();
      await expect(picker(page)).toHaveValue("0");
      await expect(page.locator("input:checked,.slide-result")).toHaveCount(0);
    },
  );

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
  await btn(page, "По смыслу с ИИ").click();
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
  await page.goto("/#presentations");
  const search = page.getByRole("searchbox", { name: "Поиск презентаций" });
  for (const phrase of ["шредингер уравнение", "Шрёдингер"]) {
    await search.fill(phrase);
    await expect(page.locator(".presentation-card > h2")).toHaveText([
      "Уравнение Шрёдингера",
    ]);
  }
  await page.goto("/#lab");
  await field(page, "Найти эксперимент").fill("туннелирование барьер");
  await expect(page.locator('a[href="#lab/tunnel"]')).toBeVisible();
});

test("refresh in teacher preview never shows the answer key, even if the device copy is missing", async ({
  page,
}) => {
  await page.goto("/#author?template=practice/polarizers");
  await btn(page, "Показ").click();
  await btn(page, "Далее").click();
  await expect(picker(page)).toHaveValue("1");
  // Simulate Firefox's new navigation on reload, without history state.
  await expect(page).toHaveURL(/#author\?projector=/);
  await page.evaluate(() => history.replaceState(null, ""));
  await page.reload();
  await expect(picker(page)).toHaveValue("1");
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
  await btn(page, "Показать QR").click();
  await expect(page.getByRole("alert")).toContainText(
    "Слайд 1. Проверьте формулу",
  );
  await expect(text).toBeFocused();
  await expect(text).toHaveValue(bad);
  await text.fill(String.raw`Период $T=\frac{2\pi}{\omega}$`);
  await page.getByRole("button", { name: /^Слайд 2\./ }).click();
  await field(page, "Текст вопроса").fill(
    "Что станет с периодом при увеличении частоты вдвое?",
  );
  const question = field(page, "Текст вопроса");
  await expect(question).toBeFocused();
  for (const action of ["Переместить", "Изменить ширину"]) {
    const handle = btn(page, action + " · Текст вопроса");
    await expect(handle).toBeInViewport({ ratio: 0.95 });
    const box = (await handle.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(
      (await question.boundingBox())!.y,
    );
  }
  await field(page, "Вариант 1").fill("Уменьшится вдвое");
  await btn(page, "Публикация").click();
  await btn(page, "Опубликовать").click();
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
  await expect(name).toHaveValue("Третий поляризатор");
  await name.fill("Черновик о свете");
  await page.goto("/#author?template=practice/polarizers");
  await expect(name).toHaveValue("Третий поляризатор");
  await expect(page).toHaveURL(/#author$/);
  await page.reload();
  await btn(page, "Лекции").click();
  const local = page
    .locator(".studio-lists section")
    .first()
    .locator(".studio-item");
  await expect(local).toHaveCount(3);
  await local.filter({ hasText: "Мой конспект о потоке" }).click();
  await expect(name).toHaveValue("Мой конспект о потоке");
});
