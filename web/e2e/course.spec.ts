import { localRole } from "../tests/localRole";
import { expect, test } from "@playwright/test";

test("roadmap opens the original lecture outline without a direct presentation download", async ({
  page,
  request,
}) => {
  await page.goto("/#program");
  await expect(page.locator(".course-materials .lectures")).toHaveCount(16);
  await page.locator('a[href^="#materials/1?"]').click();
  await expect(
    page.getByRole("heading", {
      name: "Поляризация света и фазовые пластинки",
    }),
  ).toBeVisible();
  await expect(page.locator('main a[href$=".pdf"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Запустить" })).toHaveCount(1);
  await expect(page.locator(".source-figure")).toHaveCount(0);
  await expect(page.locator(".outline li").first()).toBeVisible();
  await page.goto("/#credits");
  await page.locator(".source-figure summary").first().click();
  await expect(page.locator(".source-figure img").first()).toBeVisible();
  const old = await request.get("/sources/lecture-01.pdf");
  expect(old.headers()["content-type"]).not.toContain("application/pdf");
});

test("account can recheck the session after a short outage without granting roles offline", async ({
  page,
}) => {
  await localRole(page, "admin");
  await page.route("**/api/slides/status", (r) => r.fulfill({ status: 503 }), {
    times: 1,
  });
  await page.goto("/#course");
  const account = page.getByRole("button", { name: "Аккаунт", exact: true });
  await account.click();
  await expect(page.getByText("Профиль недоступен")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Администратор", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Редактор", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Проверить доступ ещё раз" }).click();
  await expect(
    page.getByRole("link", { name: "Редактор", exact: true }),
  ).toBeVisible();
  await account.click();
  await expect(
    page.getByRole("button", { name: "Администратор", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("home and main navigation no longer have a standalone room section", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Курсы", level: 1 }),
  ).toBeVisible();
  await expect(page.locator('a[href="#classroom"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Найти в курсе/ })).toHaveCount(
    1,
  );
  await expect(page.locator("nav a[href='#reference']")).toHaveCount(0);
  await expect(page.locator(".course-tile")).toHaveCount(2);
  await expect(
    page.locator(".course-tile").getByText("Программа курса"),
  ).toHaveCount(2);
  await expect(page.locator("nav a[href='#presentations']")).toHaveCount(0);
  await expect(
    page
      .getByRole("navigation", { name: "Основная навигация" })
      .getByRole("link"),
  ).toHaveText(["Курсы", "Опыты", "Сохранённое"]);
  await page
    .locator(".course-tile")
    .filter({ hasText: "Атомная физика" })
    .click();
  await expect(page).toHaveURL(/#program$/);
});

test("linked tests return to their exact lecture after a reload and an experiment, course tests return to the tab", async ({
  page,
}) => {
  for (const [path, plan, program] of [
    ["#program", "#materials/1", "wave2d-atomic"],
    ["#topics", "#lecture/12", "wave2d-general"],
  ]) {
    const url = plan + "?course=" + program;
    await page.goto("/" + path);
    await page.locator('a[href="' + url + '"]').click();
    const testLink = page
      .locator(".plan-tests a")
      .filter({ hasText: "Третий поляризатор" });
    await expect(testLink).toHaveCount(1);
    await testLink.click();
    await page.getByRole("link", { name: "Открыть опыт" }).click();
    await page.getByRole("link", { name: "Пройти тест" }).click();
    await page.reload();
    await page.getByRole("link", { name: "К лекции" }).click();
    await expect.poll(() => new URL(page.url()).hash).toBe(url);
    await page.getByRole("link", { name: "К программе" }).click();
    await page.locator(".course-tabs a").filter({ hasText: "Тесты" }).click();
    await page
      .locator(".course-materials .tests")
      .filter({ hasText: "Третий поляризатор" })
      .click();
    await page.getByRole("link", { name: "К курсу" }).click();
    await expect.poll(() => new URL(page.url()).hash).toBe(path + "?tab=tests");
  }
});

test("programs can detach a built-in test, unassigned tests stay out of the course directory, and the old index still works", async ({
  page,
}) => {
  const test = {
    id: "standalone",
    title: "Задача про свет",
    kind: "test",
    count: 1,
    questions: 1,
    revision: 1,
    published: 1,
    updated: 1,
  };
  await page.route("**/api/slides/public", (r) => r.fulfill({ json: [test] }));
  await page.route("**/api/slides/courses", (r) =>
    r.fulfill({
      json: [
        {
          id: "wave2d-atomic",
          title: "Моя программа",
          items: [
            { kind: "lecture", id: "atomic-1" },
            { kind: "practice", id: "polarizers" },
          ],
          revision: 1,
          published: 1,
          updated: 1,
        },
      ],
    }),
  );
  await page.goto("/#course");
  await page.getByRole("link", { name: /Моя программа/ }).waitFor();
  await expect(page.locator("main")).not.toContainText(test.title);
  await page.getByRole("link", { name: /Моя программа/ }).click();
  await page.locator(".course-materials .lectures").click();
  await expect(
    page.getByRole("heading", { name: "План лекции" }),
  ).toBeVisible();
  await expect(page.locator(".plan-tests")).toHaveCount(0);
  await page.goto("/#reference");
  await page
    .getByRole("textbox", { name: "Поиск по материалам курса" })
    .fill(test.title);
  await expect(page.locator('a[href^="#deck/standalone"]')).toHaveCount(0);
  await page.goto("/#practice");
  await expect(
    page.getByRole("link", { name: /Задача про свет/ }),
  ).toHaveAttribute("href", "#deck/standalone");
  await page.goto(
    "/#practice/rl?course=wave2d-general&lecture=deck%2F..%2Finvalid",
  );
  await page.getByRole("link", { name: "К курсу" }).click();
  await expect(page).toHaveURL(/#topics\?tab=tests$/);
});

test("an experiment selected without a test avoids links to another program", async ({
  page,
}) => {
  const course = {
    id: "session",
    title: "Практикум",
    revision: 1,
    published: 1,
    updated: 1,
    items: [
      { kind: "sandbox", id: "polarizers" },
      { kind: "sandbox", id: "quantum" },
    ],
  };
  await page.route("**/api/slides/courses", (r) =>
    r.fulfill({ json: [course] }),
  );
  await page.goto("/#course/session");
  for (const id of ["polarizers", "quantum"]) {
    await page.locator('a[href="#sandbox/' + id + '?course=session"]').click();
    await expect(
      page.getByRole("button", {
        name: id === "quantum" ? "Файлы" : "Поделиться",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Пройти тест|К объяснению/ }),
    ).toHaveCount(0);
    await page.getByRole("link", { name: "К опытам курса" }).click();
    await expect(page.locator(".course-materials .experiments")).toHaveCount(2);
  }
  await page.goto("/#sandbox/polarizers?course=wave2d-atomic");
  await expect(
    page.getByRole("link", { name: "К объяснению" }),
  ).toHaveAttribute("href", "#materials/1?course=wave2d-atomic");
  await page.goto("/#sandbox/polarizers");
  await expect(page.getByRole("link", { name: "Пройти тест" })).toBeVisible();
});

test("the experiment library searches graphs and workshops together, keeps filters and clears an empty result", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/#sandbox");
  const scenes = page.locator(".sandbox-card");
  const graphs = page.locator(".lab-card");
  const query = page.getByRole("searchbox", { name: "Найти эксперимент" });
  const category = page.getByRole("combobox", { name: "Раздел физики" });
  const nav = page.getByRole("navigation", { name: "Вид опытов" });
  await expect(scenes).toHaveCount(8);
  await expect(graphs).toHaveCount(32);
  await query.fill("барьер");
  await expect(scenes).toHaveCount(1);
  await expect(graphs).toHaveCount(1);
  await category.selectOption({ label: "Квантовая физика" });
  await nav.getByRole("link", { name: "Графики" }).click();
  await expect(scenes).toHaveCount(0);
  await expect(graphs).toHaveCount(1);
  await graphs.click();
  await expect(page.locator(".plot-run")).toBeVisible();
  await page.goBack();
  await expect(query).toHaveValue("барьер");
  await expect(category).toHaveValue("Квантовая физика");
  await nav.getByRole("link", { name: "Интерактивные опыты" }).click();
  await expect(scenes).toHaveCount(1);
  await expect(graphs).toHaveCount(0);
  await category.selectOption({ label: "Оптика" });
  await expect(scenes).toHaveCount(0);
  await page.getByRole("button", { name: "Сбросить фильтры" }).click();
  await expect(scenes).toHaveCount(8);
  await expect(query).toHaveValue("");
  await expect(category).toHaveValue("");
  await nav.getByRole("link", { name: "Все", exact: true }).click();
  await expect(graphs).toHaveCount(32);
});

test("self-check grades a complete attempt and resets both explanations and choices", async ({
  page,
}) => {
  await page.goto("/#practice/polarizers");
  await expect(page.getByRole("radio")).toHaveCount(0);
  await page.getByRole("button", { name: "Начать тест" }).click();
  const submit = page.getByRole("button", { name: "Проверить ответы" });
  await expect(submit).toHaveCount(0);
  await page.locator('input[name="predict"][value="0"]').check();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.locator('input[name="first"][value="0"]').check();
  await page.getByRole("button", { name: "Далее" }).click();
  await page.locator('input[name="aligned"][value="2"]').check();
  await page.getByRole("button", { name: "Завершить тест" }).click();
  await submit.click();
  await expect(page.getByText("Верно 2 из 3")).toBeVisible();
  await expect(page.locator(".quiz-explanation")).toHaveCount(3);
  await page.getByRole("button", { name: "Пройти ещё раз" }).click();
  await expect(page.locator('input[name="predict"]').first()).toBeVisible();
  await expect(page.locator("input:checked")).toHaveCount(0);
  await expect(submit).toHaveCount(0);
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
    page.getByRole("button", { name: "Выбрать слайд" }),
  ).toBeVisible();
});

test("potential editor keeps playback and simulation settings separate", async ({
  page,
}) => {
  await page.goto("/#show/15/3");
  const scene = page.locator(".embedded-quantum");
  const settings = scene.locator(".simulation-controls");
  await expect(
    settings.getByRole("spinbutton", { name: "Конечное t" }),
  ).toBeVisible();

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
  await expect(
    page.getByRole("button", { name: "Пройти по графику" }),
  ).toBeVisible();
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
  await expect(clock).toHaveText("t = 0,001");
  await page.getByRole("button", { name: "2D", exact: true }).click();
  await page.getByRole("button", { name: "Оба вида", exact: true }).click();
  await expect(clock).toHaveText("t = 0,001");
});

test("no partial tabs while an updated course and the new test metadata arrive separately", async ({
  page,
}) => {
  const next = () => {
    let release!: () => void;
    const pending = new Promise<void>((ok) => (release = ok));
    return { pending, release };
  };
  const programs = next(),
    decks = next();
  const title = "Практикум по оптике";
  await page.route("**/api/slides/courses", async (route) => {
    await programs.pending;
    await route.fulfill({
      json: [
        {
          id: "wave2d-atomic",
          title,
          published: 1,
          revision: 1,
          updated: 123,
          items: [
            { kind: "lecture", id: "atomic-1" },
            { kind: "deck", id: "three-filters" },
            { kind: "lab", id: "malus" },
          ],
        },
      ],
    });
  });
  await page.route("**/api/slides/public", async (route) => {
    await decks.pending;
    await route.fulfill({
      json: [
        {
          id: "three-filters",
          title: "Три фильтра",
          kind: "test",
          count: 3,
          questions: 3,
          revision: 1,
          published: 1,
          updated: 123,
        },
      ],
    });
  });
  try {
    await page.goto("/#program?tab=experiments");
    await expect(page.getByText("Загрузка материалов…")).toBeVisible();
    const tabs = page.locator(".course-tabs a");
    await expect(tabs).toHaveCount(0);
    programs.release();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(tabs).toHaveCount(0);
    await expect(page.locator(".course-materials a")).toHaveCount(0);
    decks.release();
    await expect(tabs).toHaveCount(3);
    await expect(tabs.nth(2)).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".course-materials a")).toContainText(
      "Закон Малюса",
    );
    await tabs.nth(1).click();
    await expect(page.locator(".course-materials a")).toContainText(
      "Три фильтра",
    );
    await expect(tabs.nth(1)).toHaveAttribute("aria-current", "page");
  } finally {
    programs.release();
    decks.release();
  }
});
