import { localRole } from "../tests/localRole";
test.beforeEach(async ({ page }) => localRole(page, "teacher"));
import { audienceRoute } from "../tests/audienceRoute";
import { expect, test, type Page, type Browser } from "@playwright/test";

const lecture = "/#lecture/12";
const openPrompt = "Показать QR";

async function startRoom(page: Page, id = 12) {
  await page.goto("/" + audienceRoute(id));
  await page.getByRole("button", { name: openPrompt, exact: true }).click();
  const dialog = page.locator(".audience-live");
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
      body: 'window.WAVE2D_CONFIG = { mockItmoId:true,classroomApiBase: "http://127.0.0.1:14418/api/classroom" };',
    }),
  );
}

test("room capacity notice keeps the projector on the same slide for retry", async ({
  page,
}) => {
  const message = "Все комнаты заняты. Повторите через 2 мин.";
  await page.route(
    "**/api/classroom/rooms",
    (route) => route.fulfill({ status: 429, json: { error: message } }),
    { times: 1 },
  );
  await page.goto("/" + audienceRoute(12));
  const open = page.getByRole("button", { name: openPrompt, exact: true });
  await expect(open).toBeVisible();
  const url = page.url();
  await open.click();
  const notice = page.getByText(message);
  await expect(notice).toBeVisible();
  await expect(page).toHaveURL(url);
  await expect(open).toBeEnabled();
  await open.click();
  await expect(
    page.getByRole("link", { name: "Ссылка для участников" }),
  ).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test("one launch action opens a normal presentation without starting a room", async ({
  page,
}) => {
  const apiRequests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/classroom")) apiRequests.push(r.url());
  });
  await page.goto(lecture);
  await expect(
    page.getByRole("heading", { name: "План лекции" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Запустить" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/#show\/12\/0$/);
  await expect(
    page.getByRole("button", { name: openPrompt, exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await expect(page).toHaveURL(/#show\/12\/1$/);
  expect(apiRequests).toHaveLength(0);
});

test("slide picker keyboard and QR preview do not start a class", async ({
  page,
}) => {
  const rooms: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/classroom/rooms")) rooms.push(r.url());
  });
  await page.goto(lecture);
  await page.getByRole("link", { name: "Запустить" }).click();
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await expect(page).toHaveURL(/#show\/12\/1$/);
  const picker = page.getByRole("button", { name: "Выбрать слайд" });
  await picker.click();
  const grid = page.locator("dialog .jump-grid");
  const current = grid.locator("[aria-current]");
  await expect(current).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(grid.getByRole("button").nth(2)).toBeFocused();
  await page.keyboard.press("End");
  await expect(grid.getByRole("button").last()).toBeFocused();
  await expect(page).toHaveURL(/#show\/12\/1$/);
  await page.keyboard.press("Escape");
  await expect(grid).toBeHidden();
  await expect(picker).toBeFocused();
  await picker.click();
  const questions = grid.getByRole("button", { name: /QR ·/ });
  await expect(questions).toHaveCount(2);
  await questions.first().click();
  await expect(page.getByRole("button", { name: openPrompt })).toBeVisible();
  expect(new URL(page.url()).hash).toBe(audienceRoute(12));
  expect(rooms).toEqual([]);
});

test("teacher starts a room inside the lecture, gets a public QR and reopens the same room", async ({
  page,
}) => {
  const { address, dialog } = await startRoom(page);
  expect(new URL(page.url()).hash).toBe(audienceRoute(12));
  expect(address).toMatch(/#classroom\/[0-9A-F]{6}$/);
  const qr = dialog.getByRole("img", { name: /QR-код для входа в комнату/ });
  await expect(qr).toBeVisible();
  await expect
    .poll(() => qr.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(704);
  await page.getByRole("button", { name: "Назад", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await expect(dialog).toBeVisible();
  await page.reload();
  await expect(
    dialog.getByRole("link", { name: "Ссылка для участников" }),
  ).toHaveAttribute("href", address);
  await expect(dialog.getByText("Ответы группы")).toBeVisible();
  const endpoint = "**/api/classroom/rooms/" + address.split("/").at(-1);
  await page.route(endpoint, (route) =>
    route.fulfill({ status: 503, json: { error: "Нет связи" } }),
  );
  await page.reload();
  await page.getByRole("button", { name: "Вернуться к заданию" }).click();
  await page.unroute(endpoint);
  await page.getByRole("button", { name: "Вернуться к QR" }).click();
  await expect(
    dialog.getByRole("link", { name: "Ссылка для участников" }),
  ).toHaveAttribute("href", address);
});

test("mobile student can answer immediately without measurements and resume the sent answer", async ({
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
    await expect(
      student.page.locator(".room-investigation, .room-measurements,table"),
    ).toHaveCount(0);
    await expect(student.page.getByRole("radio").first()).toBeEnabled();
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
    ).toHaveCount(0);
    await expect(
      student.page.getByText("Ответ принят.", { exact: true }),
    ).toBeInViewport();
    await student.page.getByRole("radio").nth(1).check();
    await expect(
      student.page.getByText("Сейчас учтён вариант A."),
    ).toBeInViewport();
    await expect(
      student.page.getByRole("button", { name: "Изменить ответ" }),
    ).toBeEnabled();
    await student.page.getByRole("radio").first().check();
    await expect(
      student.page.getByText("Ответ принят.", { exact: true }),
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
    await selectAndSend(student.page);
    await student.page
      .getByRole("radio", { name: "0,125 I₀ и 0", exact: true })
      .check();
    await student.page.getByRole("button", { name: "Изменить ответ" }).click();
    await expect(
      dialog
        .locator(".room-option")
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
      student.page.getByText(/При каком угле среднего поляризатора/),
    ).toBeVisible();
    await expect(student.page.getByRole("radio").first()).toBeEnabled();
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
    await expect(student.page.locator(".room-prompt")).toBeVisible();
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

test("permitted cross-origin configuration supports guest reading and sending from a separate browser context", async ({
  page,
  browser,
}) => {
  // Presenter authorization stays same-origin. A separate student site needs only the public room API.
  const create = page.waitForResponse(
    (r) =>
      r.url() === "http://127.0.0.1:14173/api/classroom/rooms" &&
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
  await page.goto("http://localhost:14173/" + audienceRoute(12));
  await page.getByRole("button", { name: openPrompt, exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Не удалось связаться");
  expect(new URL(page.url()).hash).toBe(audienceRoute(12));
  await expect(
    page.getByRole("link", { name: "Ссылка для участников" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: openPrompt, exact: true }),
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

test("induction vote can be revealed and a new room leaves the previous class intact", async ({
  page,
  browser,
}) => {
  const { address, dialog } = await startRoom(page, 3);
  const student = await joinAsStudent(browser, address);
  try {
    await expect(student.page.locator(".room-prompt")).toContainText("ЭДС");
    await student.page
      .getByRole("radio", { name: "Модуль удваивается, знак прежний" })
      .check();
    await student.page.getByRole("button", { name: "Отправить ответ" }).click();
    await expect(dialog.getByText("Участников: 1 · Ответов: 1")).toBeVisible();
    await dialog
      .getByRole("button", { name: "Закрыть голосование и показать ответ" })
      .click();
    await dialog.getByRole("button", { name: "Новая комната" }).click();
    await page.getByRole("button", { name: openPrompt }).click();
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

test("two students share the room without seeing each other's unsubmitted or private choices", async ({
  page,
  browser,
}) => {
  const { address, dialog } = await startRoom(page);
  const a = await joinAsStudent(browser, address);
  const b = await joinAsStudent(browser, address);
  try {
    await expect(b.page.getByRole("radio").first()).toBeEnabled();
    await expect(
      b.page.getByRole("button", { name: "Отправить ответ" }),
    ).toBeDisabled();
    await selectAndSend(a.page);
    await expect(dialog.getByText("Участников: 2 · Ответов: 1")).toBeVisible();
    await expect(b.page.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(b.page.locator(".vote-count")).toHaveCount(0);
    await b.page.getByRole("radio").last().check();
    await b.page.getByRole("button", { name: "Отправить ответ" }).click();
    await expect(dialog.locator(".vote-count")).toHaveText(["1", "0", "1"]);
    await expect(a.page.getByRole("radio").first()).toBeChecked();
    await expect(b.page.getByRole("radio").last()).toBeChecked();
  } finally {
    await Promise.all([a.context.close(), b.context.close()]);
  }
});

test("adjacent built-in QR slides keep one roster and invitation", async ({
  page,
  browser,
}) => {
  const { address, dialog } = await startRoom(page);
  const seat = await joinAsStudent(browser, address);
  try {
    await selectAndSend(seat.page);
    await expect(dialog.getByText("Участников: 1 · Ответов: 1")).toBeVisible();
    await dialog
      .getByRole("button", { name: "Закрыть голосование и показать ответ" })
      .click();
    await expect(
      dialog.getByRole("button", { name: "Скачать результаты" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Далее", exact: true }).click();
    await expect(page).toHaveURL(
      new RegExp(audienceRoute(12, "measure-symmetry") + "$"),
    );
    const link = dialog.getByRole("link", { name: "Ссылка для участников" });
    await expect(link).toHaveAttribute("href", address, { timeout: 3000 });
    await expect(dialog.getByLabel("Следующее задание")).toHaveValue(
      "measure-symmetry",
    );
    await dialog
      .getByRole("button", { name: "Начать следующий вопрос" })
      .click();
    await expect(
      seat.page.getByText(/При каком угле среднего поляризатора/),
    ).toBeVisible();
    await expect(dialog.getByText("Участников: 1 · Ответов: 0")).toBeVisible();
    await page.reload();
    await expect(link).toHaveAttribute("href", address);
    await expect(dialog.locator(".room-state")).toContainText("Задание 2");
  } finally {
    await seat.context.close();
  }
});
