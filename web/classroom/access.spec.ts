import { reloadTest } from "../tests/reloadTest";
import {
  test,
  expect,
  type Page,
  type APIRequestContext,
} from "@playwright/test";
import { randomUUID } from "node:crypto";
import { localRole } from "../tests/localRole";

const adminHeaders = { "X-Wave2D-Demo": "admin" };
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function createCourse(request: APIRequestContext) {
  const id = randomUUID();
  const title = "Практикум " + id.slice(0, 7);
  const saved = await request.put("./api/slides/editor-courses/" + id, {
    headers: adminHeaders,
    data: {
      title,
      items: [{ kind: "lecture", id: "5" }],
      mutation: randomUUID(),
      base: 0,
      mode: "publish",
    },
  });
  expect(saved.ok()).toBeTruthy();
  return { id, title, url: "./#course/" + id };
}

test("a course administrator can publish from the course, change visibility and add a lab without exposing editor data", async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  const course = await createCourse(request);
  const title = "Интерференция " + course.id.slice(0, 8);
  const manage = button(page, "Редактировать курс");
  await page.goto(course.url);
  await expect(
    page.getByRole("heading", { name: course.title, exact: true }),
  ).toBeVisible();
  await expect(manage).toHaveCount(0);
  await button(page, "Аккаунт").click();
  await button(page, "Преподаватель").click();
  await expect(
    page.getByRole("heading", { name: course.title, exact: true }),
  ).toBeVisible();
  await expect(manage).toHaveCount(0);
  await button(page, "Аккаунт").click();
  await button(page, "Администратор").click();
  await manage.click();
  await page.getByRole("link", { name: "Лекция", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Новая лекция" });
  await expect(
    form.getByRole("button", { name: course.title }),
  ).toHaveAttribute("aria-pressed", "true");
  await form.getByLabel("Название лекции").fill(title);
  await button(page, "Создать").click();
  await expect(form).toHaveCount(0);
  const publish = button(page, "Опубликовать");
  await expect(page.locator(".studio-bar")).not.toContainText("Новый тест");
  await expect(button(page, "Показать QR")).toHaveCount(0);
  await button(page, "Сохранить").click();
  await expect(page.locator(".studio-state")).toHaveText("Черновик сохранён");
  await expect(button(page, "Сохранить")).toBeDisabled();
  const listed = async () =>
    await (await request.get("./api/slides/public")).json();
  expect(await listed()).not.toContainEqual(expect.objectContaining({ title }));
  await publish.click();
  await button(page, "Опубликовать в курсе").click();
  const share = page.locator("dialog a[href*='#deck/']");
  await expect(share).toBeVisible();
  const url = (await share.getAttribute("href"))!;
  const id = url.split("#deck/")[1];
  expect(await listed()).toContainEqual(expect.objectContaining({ title, id }));
  await page.locator("dialog").getByRole("link", { name: "К курсу" }).click();
  await manage.click();
  const toggle = page.getByRole("switch", { name: new RegExp(title) });
  await expect(toggle).toBeChecked();
  const student = await browser.newPage({
    baseURL,
    viewport: { width: 375, height: 720 },
  });
  try {
    await localRole(student, "student");
    const privateFetches: string[] = [];
    student.on("request", (r) => {
      if (/api\/slides\/(editor|present)/.test(r.url()))
        privateFetches.push(r.url());
    });
    await student.goto(course.url);
    const item = student
      .locator(".course-materials a")
      .filter({ hasText: title });
    await expect(item).toHaveCount(1);
    await expect(button(student, "Редактировать курс")).toHaveCount(0);
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await student.reload();
    await expect(student.locator(".course-materials a")).toHaveCount(1);
    await expect(item).toHaveCount(0);
    expect((await request.get("./api/slides/public/" + id)).status()).toBe(404);
    expect(await listed()).not.toContainEqual(expect.objectContaining({ id }));
    await toggle.click();
    await expect(toggle).toBeChecked();
    await student.reload();
    await expect(item).toHaveCount(1);
    await item.click();
    await student.getByRole("link", { name: "Запустить" }).click();
    await expect(student.getByRole("heading", { name: title })).toBeVisible();
    expect(privateFetches).toEqual([]);
    await page.getByRole("button", { name: /^Опыты/ }).click();
    const lab = page
      .getByRole("switch", { name: /Гармонический осциллятор/ })
      .first();
    await expect(lab).not.toBeChecked();
    await lab.click();
    await expect(lab).toBeChecked();
    await student.goto(course.url + "?tab=experiments");
    await expect(student.locator(".course-materials")).toContainText(
      "Гармонический осциллятор",
    );
    await button(page, "Готово").click();
    await expect(page.locator(".course-materials")).toContainText(
      "Гармонический осциллятор",
    );
    await expect(page).toHaveURL(course.url + "?tab=experiments");
    await manage.click();
    await lab.click();
    await expect(lab).not.toBeChecked();
    await student.reload();
    await expect(student.locator(".course-materials")).toContainText(title);
    await expect(student.locator(".course-materials")).not.toContainText(
      "Гармонический осциллятор",
    );
    await button(page, "Готово").click();
    await expect(page).toHaveURL(course.url);
    await manage.click();
    await page.getByRole("link", { name: "Тест", exact: true }).click();
    const quiz = page.getByRole("dialog", { name: "Новый тест" });
    await quiz.getByLabel("Название теста").fill("Тест " + title);
    await button(page, "Создать").click();
    await expect(quiz).toHaveCount(0);
    await expect(button(page, "Показать QR")).toHaveCount(0);
    await button(page, "Разбор в конце").click();
    await button(page, "После каждого ответа").click();
    await expect(button(page, "Разбор сразу")).toBeVisible();
  } finally {
    await student.close();
  }
});

test("a practice link requests only metadata until start, then only visited questions, and can restart an expired attempt", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/slides/practice/"))
      requests.push(r.url().split("/").pop()!);
  });
  await page.goto("./#practice/polarizers");
  await expect(button(page, "Начать тест")).toBeVisible();
  expect(requests).toEqual([]);
  const firstResponse = page.waitForResponse(
    "**/api/slides/practice/polarizers/page",
  );
  await button(page, "Начать тест").click();
  const first = await (await firstResponse).json();
  expect(first.correct).toBeUndefined();
  expect(first.explanation).toBeUndefined();
  expect(requests).toEqual(["start", "page"]);
  await expect(page.getByRole("radio").first()).toBeVisible();
  await page.route(
    "**/api/slides/practice/polarizers/page",
    (r) => r.fulfill({ status: 410, json: { error: "Попытка истекла." } }),
    { times: 1 },
  );
  await button(page, "Далее").click();
  await expect(button(page, "Начать заново")).toBeVisible();
  expect(requests).toEqual(["start", "page", "page"]);
  await button(page, "Начать заново").click();
  await expect(page.getByRole("radio").first()).toBeVisible();
  await expect(page.locator(".slide-counter")).toHaveText(/^1 \/ 3/);
  await expect(page.locator("input:checked")).toHaveCount(0);
  expect(requests).toEqual(["start", "page", "page", "start", "page"]);
  // A return via the course is a new visit. The student can choose to
  // continue or restart, and we must not request the test on their behalf.
  await button(page, "К курсам").click();
  await expect(page.locator(".test-intro,.slide-counter")).toHaveCount(0);
  await page.goto("./#practice/polarizers");
  await expect(button(page, "Продолжить")).toBeVisible();
  expect(requests).toEqual(["start", "page", "page", "start", "page"]);
  await button(page, "Продолжить").click();
  await expect(page.getByRole("radio").first()).toBeVisible();
  expect(requests).toEqual(["start", "page", "page", "start", "page", "start"]);
});

test("a lost grading receipt cannot turn a checked answer back into an editable guess", async ({
  page,
}) => {
  await page.goto("./#practice/rl");
  await button(page, "Начать тест").click();
  for (let n = 0; n < 3; n++) {
    if (n) await button(page, "Далее").click();
    await page.getByRole("radio").first().check();
  }
  await button(page, "Завершить тест").click();
  await page.route(
    "**/api/slides/practice/rl/attempt",
    async (route) => {
      const receipt = await route.fetch();
      expect(receipt.ok()).toBeTruthy();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await button(page, "Проверить ответы").click();
  await expect(page.getByRole("alert")).toContainText("Нет связи");
  await reloadTest(page);
  await expect(page.locator(".test-results h1")).toHaveText(/Верно \d из 3/);
  await page.locator(".review-row").first().click();
  await expect(page.getByRole("radio").first()).toBeChecked();
  await expect(page.getByRole("radio").first()).toBeDisabled();
});

test("course copy opens an independent draft and narrow formula controls leave the preceding text visible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await localRole(page, "admin");
  await page.goto("./#program");
  await button(page, "Редактировать курс").click();
  const original = "Поляризация света и фазовые пластинки";
  const copy = page.getByRole("link", { name: "Создать копию " + original });
  await expect(copy).toBeInViewport();
  await expect(copy).toHaveText("Создать копию");
  await expect(copy).toHaveCSS("border-top-width", "1px");
  await expect(copy.locator("svg")).toHaveCount(1);
  await copy.click();
  const title = page.getByLabel("Название лекции", { exact: true });
  await expect(title).toHaveValue(original);
  await page.locator(".slide-block[data-block=formula] .katex").click();
  const equation = page.getByRole("textbox", { name: "Формула", exact: true });
  await expect(equation).toBeFocused();
  await page.evaluate(() => document.fonts.ready);
  await expect(
    page.locator("[data-block=formula] > .block-actions"),
  ).toBeInViewport({ ratio: 0.98 });
  await expect
    .poll(() =>
      page
        .locator("[data-block=formula] > .block-actions")
        .evaluate((toolbar) => {
          const rect = toolbar.getBoundingClientRect();
          return Array.from(document.querySelectorAll(".slide-block")).every(
            (el) => {
              const b = el.getBoundingClientRect();
              return (
                b.right <= rect.left ||
                b.left >= rect.right ||
                b.bottom <= rect.top ||
                b.top >= rect.bottom
              );
            },
          );
        }),
    )
    .toBe(true);
  await equation.press("Enter");
  const save = button(page, "Сохранить");
  const y = (await save.boundingBox())!.y;
  await title.fill("Семинар по поляризации");
  await expect(title).toBeFocused();
  // Losing focus happens between pointerdown and click in mobile WebKit.
  expect((await save.boundingBox())!.y).toBeCloseTo(y, 0);
  await save.click();
  await expect(page.locator(".studio-state")).toHaveText("Черновик сохранён");
  await page.goto("./#program");
  await expect(
    page.locator(".course-materials .lectures").first(),
  ).toContainText(original);
  await expect(page.locator(".course-materials")).not.toContainText(
    "Семинар по поляризации",
  );
});
