import { expect, test } from "@playwright/test";

test("roadmap opens the original lecture outline without a direct presentation download", async ({
  page,
  request,
}) => {
  await page.goto("/#program");
  await expect(page.locator(".roadmap-lesson")).toHaveCount(16);
  await page.locator('a[href="#materials/1"]').click();
  await expect(
    page.getByRole("heading", {
      name: "Поляризация света и фазовые пластинки",
    }),
  ).toBeVisible();
  await expect(page.locator('main a[href$=".pdf"]')).toHaveCount(0);
  await page.locator(".source-figure summary").click();
  await expect(page.locator(".source-figure img")).toBeVisible();
  const old = await request.get("/sources/lecture-01.pdf");
  expect(old.headers()["content-type"]).not.toContain("application/pdf");
});

test("home and main navigation no longer have a standalone room section", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Интерактивная физика" }),
  ).toBeVisible();
  await expect(page.locator('a[href="#classroom"]')).toHaveCount(0);
  await expect(page.getByRole("button",{name:/Найти в курсе/})).toHaveCount(1);
  await expect(page.locator("nav a[href='#reference']")).toHaveCount(0);
  await page
    .getByRole("link", { name: "Программа курса", exact: true })
    .click();
  await expect(page).toHaveURL(/#program$/);
});

test("self-check grades a complete attempt and resets both explanations and choices", async ({
  page,
}) => {
  await page.goto("/#practice/polarizers");
  const submit = page.getByRole("button", { name: "Проверить ответы" });
  await expect(submit).toBeDisabled();
  await page.locator('input[name="predict"][value="0"]').check();
  await page.getByRole("button",{name:"Далее"}).click();
  await page.locator('input[name="first"][value="0"]').check();
  await page.getByRole("button",{name:"Далее"}).click();
  await page.locator('input[name="aligned"][value="2"]').check();
  await submit.click();
  await expect(page.getByText("Верно 2 из 3")).toBeVisible();
  await expect(page.locator(".quiz-explanation")).toHaveCount(3);
  await page.getByRole("button", { name: "Пройти ещё раз" }).click();
  await expect(page.locator("input:checked")).toHaveCount(0);
  await expect(submit).toBeDisabled();
});

test("polarizer link restores a removed filter and the actual output changes when the filter is inserted", async ({
  page,
}) => {
  const settings = encodeURIComponent(
    JSON.stringify({ analyzer: 90, middle: 45, $inserted: false }),
  );
  await page.goto("/#sandbox/polarizers?settings=" + settings);
  await expect(page.locator(".workshop-readings")).toContainText("0 I₀");
  await page.getByRole("button", { name: "Вставить средний фильтр" }).click();
  await expect(page.locator(".workshop-readings")).toContainText("0,125 I₀");
});

test("the graph cursor changes what the assistant receives, while unconfigured submission stays disabled", async ({
  page,
}) => {
  await page.goto("/#lab/malus");
  await page
    .getByRole("slider", { name: "Положение маркера" })
    .press("ArrowRight");
  await page.getByRole("button", { name: "Объяснить график с ИИ" }).click();
  await page.locator(".context-preview > summary").click();
  await expect(
    page.getByText(/Выбранная точка: Угол анализатора = 0\.18750/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Отправить вопрос" }),
  ).toBeDisabled();
});

test("legacy scene links open the integrated lecture player", async ({
  page,
}) => {
  await page.goto("/#polarization/pulse");
  await expect(page).toHaveURL(/#show\/8\/\d+$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Конечный импульс" }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Этап лекции" }),
  ).toBeVisible();
});

test("potential editor keeps playback and simulation settings separate", async ({ page }) => {
  await page.goto("/#show/15/3");
  const scene = page.locator(".embedded-quantum");
  const settings = scene.locator(".simulation-controls");
  await expect(settings.getByRole("spinbutton", { name: "Конечное t" })).toBeVisible();

  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 800 });
    // Measure the whole layout in one frame. Separate browser calls could
    // mix desktop and phone coordinates during the slide's fit transition.
    await expect
      .poll(() =>
        scene.evaluate((el) => {
          const bounds = (selector: string) =>
            el.querySelector(selector)!.getBoundingClientRect();
          const frame = el.getBoundingClientRect();
          const play = bounds(".playback-controls");
          const options = bounds(".simulation-controls");
          return {
            fitted: frame.width <= window.innerWidth,
            separate: play.right <= options.left || play.bottom <= options.top,
            contained: [play, options].every(
              (r) =>
                r.width > 0 &&
                r.height > 0 &&
                r.left >= frame.left &&
                r.right <= frame.right &&
                r.top >= frame.top &&
                r.bottom <= frame.bottom,
            ),
            legend:
              window.innerWidth > 320 ||
              bounds(".stage").bottom <= bounds(".potential-legend").top,
          };
        }),
      )
      .toEqual({ fitted: true, separate: true, contained: true, legend: true });
  }
});

test("importing a running wave freezes the animation at the saved moment", async ({
  page,
}) => {
  await page.goto("/#lab/wave");
  await page.getByRole("button", { name: "Изменять время" }).click();
  await expect(
    page.getByRole("button", { name: "Остановить эволюцию" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Пройти по графику" }).click();
  await expect(page.getByRole("button", { name: "Пауза" })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: "wave.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        experiment: "wave",
        title: "Saved moment",
        parameters: { time: 0.4, frequency: 2, amplitude: 1, speed: 3 },
      }),
    ),
  });
  await expect(page.getByText("Параметры восстановлены.")).toBeVisible();
  const time = page.getByRole("slider", { name: "Момент времени" });
  const cursor = page.getByRole("slider", { name: "Положение маркера" });
  await expect(time).toHaveValue("0.4");
  // Browsers round the range value to its step, even for an incorrect frame.
  await expect(time).toHaveAttribute("value", "0.4");
  await expect(cursor).toHaveAttribute("value", "0");
  await expect(page.getByRole("button", { name: "Пройти по графику" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Изменять время" }),
  ).toBeVisible();
});

test("a real Worker advances the quantum packet and keeps its time when switching views", async ({
  page,
}) => {
  await page.goto("/#sandbox/quantum");
  const clock = page.locator(".quantum-lab .model-chip");
  await expect(clock).toHaveText("t = 0");
  await page.getByRole("button", { name: "Один шаг" }).click();
  await expect(clock).toHaveText("t = 0,006");
  await page.getByRole("button", { name: "2D", exact: true }).click();
  await page.getByRole("button", { name: "Оба вида", exact: true }).click();
  await expect(clock).toHaveText("t = 0,006");
});
