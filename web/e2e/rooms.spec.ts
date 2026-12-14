import { expect, test, type Page, type Browser } from "@playwright/test";

const lecture = "/#lecture/12";
const openPrompt = "Задание для аудитории";

async function startRoom(page: Page) {
  await page.goto(lecture);
  await page.getByRole("button", { name: openPrompt, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: openPrompt });
  await dialog
    .getByRole("button", { name: "Запустить задание", exact: true })
    .click();
  const invite = dialog.getByRole("link", { name: "Ссылка для участников" });
  await expect(invite).toBeVisible();
  return { dialog, address: (await invite.getAttribute("href"))! };
}

async function joinAsStudent(
  browser: Browser,
  address: string,
  width?: number,
) {
  const context = await browser.newContext(
    width ? { viewport: { width, height: 640 } } : {},
  );
  const page = await context.newPage();
  await page.goto(address);
  await page.getByRole("button", { name: "Участвовать", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Отправить ответ" }),
  ).toBeVisible();
  return { page, context };
}

async function measure(page: Page, target: string) {
  await page
    .getByRole("button", { name: "Выставить " + target, exact: true })
    .click();
  await page
    .getByRole("button", { name: "Записать показание", exact: true })
    .click();
}

async function selectAndSend(page: Page) {
  await page.getByRole("radio", { name: "0 и 0,125 I₀", exact: true }).check();
  await page.getByRole("button", { name: "Отправить ответ" }).click();
  await expect(page.getByText("Ответ принят.", { exact: true })).toBeVisible();
}

async function useSeparateAPI(page: Page) {
  // Only the runtime deployment config changes; every API request reaches the real Go server.
  await page.route("**/wave2d-config.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: 'window.WAVE2D_CONFIG = { classroomApiBase: "http://127.0.0.1:14418/api/classroom" };',
    }),
  );
}

test("launch offers a choice and a normal presentation never starts or shows a room", async ({
  page,
}) => {
  const apiRequests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/classroom")) apiRequests.push(r.url());
  });
  await page.goto(lecture);
  await page.getByRole("button", { name: "Показать по шагам" }).click();
  const launch = page.getByRole("dialog", { name: "Режим показа" });
  await expect(
    launch.getByRole("radio", { name: "Без заданий для аудитории" }),
  ).toBeChecked();
  await launch.getByRole("button", { name: "Начать показ" }).click();
  await expect(page).toHaveURL(/#show\/12\/0$/);
  await expect(
    page.getByRole("button", { name: openPrompt, exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await expect(page).toHaveURL(/#show\/12\/1$/);
  expect(apiRequests).toHaveLength(0);
});

test("presentation keeps opt-in across steps and modal keyboard controls leave the step in place", async ({
  page,
}) => {
  await page.goto(lecture);
  await page.getByRole("button", { name: "Показать по шагам" }).click();
  const launch = page.getByRole("dialog", { name: "Режим показа" });
  await launch
    .getByRole("radio", { name: "С заданиями для аудитории" })
    .check();
  await launch.getByRole("button", { name: "Начать показ" }).click();
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await expect(page).toHaveURL(/#show\/12\/1\?poll=1$/);
  await page.getByRole("button", { name: openPrompt, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: openPrompt });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("combobox").press("ArrowRight");
  await expect(page).toHaveURL(/#show\/12\/1\?poll=1$/);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("teacher starts a room inside the lecture, gets a public QR and reopens the same room", async ({
  page,
}) => {
  const { address, dialog } = await startRoom(page);
  await expect(page).toHaveURL(/#lecture\/12$/);
  expect(address).toMatch(/#classroom\/[0-9A-F]{6}$/);
  const qr = dialog.getByRole("img", { name: /QR-код для входа в комнату/ });
  await expect(qr).toBeVisible();
  await expect
    .poll(() => qr.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(352);
  await dialog.getByRole("button", { name: "Закрыть", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: openPrompt, exact: true }).click();
  await expect(
    dialog.getByRole("link", { name: "Ссылка для участников" }),
  ).toHaveAttribute("href", address);
  await expect(dialog.getByText("Ответы группы")).toBeVisible();
});

test("mobile student must record both physical measurements before voting and can resume the sent answer", async ({
  page,
  browser,
}) => {
  const { address, dialog } = await startRoom(page);
  const student = await joinAsStudent(browser, address, 320);
  try {
    const submit = student.page.getByRole("button", {
      name: "Отправить ответ",
    });
    await expect(submit).toBeDisabled();
    await measure(student.page, "0 °");
    await expect(submit).toBeDisabled();
    await measure(student.page, "45 °");
    const table = student.page.getByRole("table");
    await expect(table.getByRole("row", { name: "0 ° 0 I₀" })).toBeVisible();
    await expect(
      table.getByRole("row", { name: "45 ° 0,125 I₀" }),
    ).toBeVisible();
    expect(
      await student.page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await selectAndSend(student.page);
    await expect(dialog.getByText("Участников: 1 · Ответов: 1")).toBeVisible();
    await student.page.reload();
    await expect(
      student.page.getByRole("radio", { name: "0 и 0,125 I₀" }),
    ).toBeChecked();
    await expect(
      student.page.getByRole("button", { name: "Изменить ответ" }),
    ).toBeVisible();
  } finally {
    await student.context.close();
  }
});

test("student can replace a response once, reveal is shared, and next round clears the previous attempt", async ({
  page,
  browser,
}) => {
  const { address, dialog } = await startRoom(page);
  const student = await joinAsStudent(browser, address);
  try {
    await measure(student.page, "0 °");
    await measure(student.page, "45 °");
    await selectAndSend(student.page);
    await student.page
      .getByRole("radio", { name: "0,125 I₀ и 0", exact: true })
      .check();
    await student.page.getByRole("button", { name: "Изменить ответ" }).click();
    await expect(
      dialog
        .locator(".quiz-choice")
        .filter({ hasText: "0,125 I₀ и 0" })
        .locator(".vote-count"),
    ).toHaveText("1");
    await expect(dialog.getByText("Участников: 1 · Ответов: 1")).toBeVisible();
    await expect(student.page.getByText(/Верный ответ:/)).toHaveCount(0);
    await dialog
      .getByRole("button", { name: "Закрыть голосование и показать ответ" })
      .click();
    await expect(
      student.page.getByText("Верный ответ: 0 и 0,125 I₀"),
    ).toBeVisible();
    await expect(student.page.getByRole("radio").first()).toBeDisabled();
    await dialog
      .getByRole("button", { name: "Начать следующий вопрос" })
      .click();
    await expect(
      student.page.getByText(/Сравните прошедший свет при 30° и 60°/),
    ).toBeVisible();
    await expect(
      student.page.getByRole("table").getByRole("row", { name: "30 ° —" }),
    ).toBeVisible();
    await expect(student.page.locator("input:checked")).toHaveCount(0);
    await expect(
      student.page.getByRole("button", { name: "Отправить ответ" }),
    ).toBeDisabled();
  } finally {
    await student.context.close();
  }
});

test("network interruption keeps the task visible and polling resumes on reconnect", async ({
  page,
  browser,
}) => {
  const { address, dialog } = await startRoom(page);
  const student = await joinAsStudent(browser, address);
  try {
    const api = "**/api/classroom/rooms/*";
    await student.page.route(api, (route) =>
      route.abort("internetdisconnected"),
    );
    await expect(
      student.page.getByText(/Не удалось связаться с сервисом голосования/),
    ).toBeVisible();
    await expect(
      student.page.getByRole("region", { name: "Установка для измерений" }),
    ).toBeVisible();
    await dialog
      .getByRole("button", { name: "Закрыть голосование и показать ответ" })
      .click();
    await student.page.unroute(api);
    await expect(
      student.page.getByText("Верный ответ: 0 и 0,125 I₀"),
    ).toBeVisible({ timeout: 10_000 });
    await expect(student.page.getByText(/Не удалось связаться/)).toHaveCount(0);
  } finally {
    await student.context.close();
  }
});

test("permitted cross-origin configuration supports creation, reading and sending from a separate browser context", async ({
  page,
  browser,
}) => {
  await useSeparateAPI(page);
  const create = page.waitForResponse(
    (r) =>
      r.url() === "http://127.0.0.1:14418/api/classroom/rooms" &&
      r.request().method() === "POST",
  );
  const { address, dialog } = await startRoom(page);
  expect((await create).status()).toBe(201);
  const context = await browser.newContext();
  try {
    const student = await context.newPage();
    await useSeparateAPI(student);
    await student.goto(address);
    await student
      .getByRole("button", { name: "Участвовать", exact: true })
      .click();
    await measure(student, "0 °");
    await measure(student, "45 °");
    const answer = student.waitForResponse(
      (r) =>
        r.url().includes(":14418/api/classroom/rooms/") &&
        r.url().endsWith("/answer"),
    );
    await selectAndSend(student);
    expect((await answer).status()).toBe(200);
    await expect(dialog.getByText("Участников: 1 · Ответов: 1")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("an unapproved origin shows a connection error and keeps the lecture open", async ({
  page,
}) => {
  await useSeparateAPI(page);
  await page.goto("http://localhost:14173" + lecture);
  await page.getByRole("button", { name: openPrompt, exact: true }).click();
  await page
    .getByRole("button", { name: "Запустить задание", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Не удалось связаться");
  await expect(page).toHaveURL(/#lecture\/12$/);
  await expect(
    page.getByRole("link", { name: "Ссылка для участников" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Запустить задание", exact: true }),
  ).toBeEnabled();
});

test("clients without crypto.randomUUID can create and join rooms", async ({
  page,
  browser,
}) => {
  const fallback = () =>
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      value: undefined,
    });
  await page.addInitScript(fallback);
  const { address, dialog } = await startRoom(page);
  const context = await browser.newContext();
  try {
    await context.addInitScript(fallback);
    const student = await context.newPage();
    await student.goto(address);
    await student.getByRole("button", { name: "Участвовать" }).click();
    await expect(
      student.getByRole("button", { name: "Отправить ответ" }),
    ).toBeVisible();
    await expect(dialog.getByText("Участников: 1 · Ответов: 0")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("a missing room explains the problem and offers a way back to the course", async ({
  page,
}) => {
  await page.goto("/#classroom/NOT-A-CODE");
  await expect(page.getByRole("status")).toContainText("Проверьте код комнаты");
  await expect(
    page.getByRole("main").getByRole("link", { name: "Программа курса" }),
  ).toBeVisible();
  await page.goto("/#classroom/000000");
  await expect(page.getByRole("status")).toContainText("Комната не найдена");
});

test("induction task samples a partially overlapping frame and shows the expected signed EMF", async ({
  page,
  browser,
}) => {
  await page.goto("/#lecture/3");
  await page.getByRole("button", { name: openPrompt, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: openPrompt });
  await dialog
    .getByRole("button", { name: "Запустить задание", exact: true })
    .click();
  const address = (await dialog
    .getByRole("link", { name: "Ссылка для участников" })
    .getAttribute("href"))!;
  const student = await joinAsStudent(browser, address);
  try {
    await measure(student.page, "0,3 Тл");
    await measure(student.page, "0,6 Тл");
    const table = student.page.getByRole("table");
    await expect(table).toContainText("-0,75 В");
    await expect(table).toContainText("-1,5 В");
    await student.page
      .getByRole("radio", { name: "Модуль удваивается, знак прежний" })
      .check();
    await student.page.getByRole("button", { name: "Отправить ответ" }).click();
    await expect(dialog.getByText("Участников: 1 · Ответов: 1")).toBeVisible();
    await dialog
      .getByRole("button", { name: "Закрыть голосование и показать ответ" })
      .click();
    await dialog.getByRole("button", { name: "Новая комната" }).click();
    await dialog.getByRole("button", { name: "Запустить задание" }).click();
    await expect(dialog.getByText("Участников: 0 · Ответов: 0")).toBeVisible();
    await expect(
      dialog.getByRole("link", { name: "Ссылка для участников" }),
    ).not.toHaveAttribute("href", address);
    await expect(student.page.locator(".room-heading")).toContainText("Разбор");
    await expect(student.page.locator(".vote-count")).toHaveText([
      "1",
      "0",
      "0",
    ]);
  } finally {
    await student.context.close();
  }
});

test("two students share the room but neither can change the other student's local measurements", async ({
  page,
  browser,
}) => {
  const { address, dialog } = await startRoom(page);
  const a = await joinAsStudent(browser, address);
  const b = await joinAsStudent(browser, address);
  try {
    await measure(a.page, "0 °");
    await measure(a.page, "45 °");
    await expect(
      b.page.getByRole("table").getByRole("row", { name: "0 ° —" }),
    ).toBeVisible();
    await expect(
      b.page.getByRole("button", { name: "Отправить ответ" }),
    ).toBeDisabled();
    await selectAndSend(a.page);
    await expect(dialog.getByText("Участников: 2 · Ответов: 1")).toBeVisible();
  } finally {
    await Promise.all([a.context.close(), b.context.close()]);
  }
});
