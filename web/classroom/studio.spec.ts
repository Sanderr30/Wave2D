import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import jsQR from "jsqr";

const credential = process.env.WAVE2D_TEST_KEY ?? "";
test.skip(
  !credential,
  "A private key for an isolated test volume is required.",
);
test.use({ trace: "off", screenshot: "off", video: "off" });
const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });

async function checkSharing(page: Page, name: string, address: string) {
  // Simulate an HTTP classroom LAN and a denied clipboard permission without
  // touching the clipboard of the developer running the test.
  await page.evaluate((missing) => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: missing
        ? undefined
        : {
            async writeText() {
              throw new DOMException("Clipboard disabled", "NotAllowedError");
            },
          },
    });
  }, name === "Адрес задания");
  await btn(page, "Скопировать ссылку").click();
  const manual = page.getByText("Скопируйте выделенную ссылку вручную.");
  await expect(manual).toBeVisible();
  const input = field(page, name);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(address);
  expect(
    await input.evaluate((node: HTMLInputElement) =>
      node.value.slice(node.selectionStart!, node.selectionEnd!),
    ),
  ).toBe(address);

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        async writeText(text: string) {
          document.documentElement.dataset.lastCopied = text;
        },
      },
    });
  });
  await btn(page, "Скопировать ссылку").click();
  await expect(btn(page, "Ссылка скопирована")).toBeVisible();
  await expect(manual).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute(
    "data-last-copied",
    address,
  );
}

async function login(page: Page) {
  await page.getByLabel("Ключ преподавателя").fill(credential);
  await btn(page, "Продолжить").click();
  await expect(
    page.getByRole("dialog", { name: "Вход для преподавателя" }),
  ).toHaveCount(0);
}
async function scan(page: Page) {
  const img = page.getByRole("img", { name: /^QR-код/ });
  await expect(img).toBeVisible();
  // Decode the pixels that a camera sees, independently of the adjacent link.
  const pixels = await img.evaluate(async (el: HTMLImageElement) => {
    await el.decode();
    const canvas = document.createElement("canvas");
    const size =
      (canvas.width =
      canvas.height =
        Math.round(el.getBoundingClientRect().width));
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(el, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    return { size, bytes: Array.from(data) };
  });
  const code = jsQR(
    new Uint8ClampedArray(pixels.bytes),
    pixels.size,
    pixels.size,
  );
  expect(code).toBeTruthy();
  return code!.data;
}

test("a decoded QR opens the current question, reload never projects the key, and final practice is graded by the server", async ({
  page: host,
  browser,
  baseURL,
  request,
}) => {
  const name = "QR " + randomUUID().slice(0, 8);
  await host.setViewportSize({ width: 1024, height: 600 });
  await host.goto("./?from=teacher#author?template=practice/polarizers");
  await field(host, "Название лекции").fill(name);
  await expect(
    host.getByRole("combobox", { name: "Разбор самопроверки" }),
  ).toHaveValue("end");
  await btn(host, "Текст").click();
  await field(host, "Текст слайда").fill("Три поляризатора");
  await btn(host, "Текст").click();
  await field(host, "Текст · блок 1").fill("**Идеальные** фильтры");
  await btn(host, "Формула").click();
  await field(host, "Формула").fill("I_0");
  await btn(host, "Формула").click();
  await field(host, "Формула · блок 2").fill(String.raw`\theta = 45^\circ`);
  await btn(host, "Публикация").click();
  await btn(host, "Опубликовать").click();
  await login(host);
  const link = host.locator('dialog a[href*="#deck/"]');
  await expect(link).toBeVisible();
  const url = (await link.getAttribute("href"))!;
  expect(url.split("#")[0]).toBe(baseURL);
  await checkSharing(host, "Адрес презентации", url);
  const id = url.split("#deck/")[1];
  await btn(host, "Закрыть").click();
  await expect(btn(host, "Показать QR")).toBeInViewport();
  await btn(host, "Показать QR").click();
  await expect(host.getByLabel("Вход по QR-коду")).toBeChecked();
  await btn(host, "Открыть голосование").click();
  const address = await scan(host);
  expect(address).toMatch(/#classroom\/[0-9A-F]{6}\/lecture$/);
  expect(address.split("#")[0]).toBe(baseURL);
  const fragment = new URLSearchParams(host.url().split("#author?")[1]);
  expect([...fragment.keys()].sort()).toEqual([
    "projector",
    "room",
    "slide",
    "v",
  ]);
  expect(fragment.get("room")).toBe(address.split("/").at(-2));
  expect(address).toBe(await host.getByLabel("Адрес задания").inputValue());
  await checkSharing(host, "Адрес задания", address);
  const guest = await browser.newPage({
    viewport: { width: 360, height: 690 },
  });
  const student = await browser.newPage({
    viewport: { width: 390, height: 760 },
  });
  try {
    await guest.goto(url + "/questions");
    const remote = await (
      await request.get("./api/slides/public/" + id)
    ).json();
    expect(remote.deck.feedback).toBe("end");
    for (const s of remote.deck.slides) {
      expect(s.correct).toBeUndefined();
      expect(s.explanation).toBeUndefined();
    }
    await student.goto(address);
    await expect(student.locator(".room-prompt strong")).toHaveText(
      "Идеальные",
    );
    await expect(student.locator(".room-prompt .katex")).toHaveCount(2);
    await expect(student.getByRole("radio")).toHaveCount(0);
    await btn(student, "Участвовать").click();
    await student.getByRole("radio").first().check();
    await btn(student, "Отправить ответ").click();
    await expect(student.getByText("Ответ принят.")).toBeVisible();
    await host.reload();
    await expect(host.locator(".editable,.answer-key")).toHaveCount(0);
    await expect(
      host.getByRole("dialog", { name: "Голосование" }),
    ).toBeVisible();
    await expect(host.locator(".vote-count")).toHaveText(["1", "0"]);
    expect(await scan(host)).toBe(address);
    await expect(student.locator(".quiz-explanation")).toHaveCount(0);
    for (const [i, name] of ["Да, I / I₀ = 1/8", "I₀/2", "Ноль"].entries()) {
      if (i) await btn(guest, "Далее").click();
      await guest.getByRole("radio", { name, exact: true }).check();
      await expect(
        guest.locator(".quiz-explanation,.slide-result"),
      ).toHaveCount(0);
    }
    await btn(guest, "Проверить ответы").click();
    await expect(guest.getByRole("alert")).toContainText("Идёт голосование");
    await expect(guest.locator(".quiz-explanation,.slide-result")).toHaveCount(
      0,
    );
    await btn(host, "Закрыть голосование и показать ответ").click();
    await expect(student.locator(".quiz-explanation")).toContainText("Верно.");
    await expect(btn(host, "Начать следующий вопрос")).toBeInViewport();
    await btn(guest, "Проверить ответы").click();
    await expect(guest.getByText("Верно 3 из 3")).toBeVisible();
    await guest.reload();
    await expect(guest.getByText("Верно 3 из 3")).toBeVisible();
    await btn(host, "Начать следующий вопрос").click();
    await expect(student.locator(".room-heading")).toContainText("Задание 2");
    await expect(student.locator("input:checked")).toHaveCount(0);
    await student.getByRole("radio", { name: "I₀/2", exact: true }).check();
    await btn(student, "Отправить ответ").click();
    await expect(student.getByText("Ответ принят.")).toBeVisible();
    await host.reload();
    await expect(
      host.getByRole("dialog").locator(".room-prompt"),
    ).toContainText("На первый идеальный");
    await expect(host.locator(".editable,.answer-key")).toHaveCount(0);
    await btn(host, "Закрыть").click();
    await btn(host, "Далее").click();
    await expect(host.getByRole("status")).toContainText(
      "Идёт голосование на слайде 2",
    );
    await btn(host, "Вернуться к QR").click();
    await btn(host, "Закрыть голосование и показать ответ").click();
    await expect(student.locator(".quiz-explanation")).toContainText("Верно.");
  } finally {
    await student.close();
    await guest.close();
  }
});

test("use a lecture as a template, inspect older versions without restoring and open a detached copy", async ({
  page,
}) => {
  const name = "Атом " + randomUUID().slice(0, 7);
  await page.goto("./#presentations");
  await page
    .getByRole("link", { name: /Использовать шаблон «Магнитное поле»/ })
    .click();
  await expect(page).toHaveURL(/#author$/);
  await expect(page.locator(".slide-mini")).toHaveCount(15);
  await field(page, "Название лекции").fill(name);
  await btn(page, "Сохранить").click();
  await login(page);
  await expect(page.locator(".studio-state")).toHaveText("На сервере · v1");
  await page.locator(".slide-mini").nth(4).click();
  const previous = await field(page, "Заголовок слайда").inputValue();
  await field(page, "Заголовок слайда").fill("Новый заголовок");
  await btn(page, "Сохранить").click();
  await expect(page.locator(".studio-state")).toHaveText("На сервере · v2");
  await btn(page, "Версии").click();
  const dialog = page.getByRole("dialog");
  const select = dialog.getByRole("combobox", { name: "Слайд версии" });
  await expect(select).toHaveValue("4");
  await expect(dialog.getByRole("heading", { level: 1 })).toHaveText(
    "Новый заголовок",
  );
  await dialog.getByRole("button", { name: /Версия 1 / }).click();
  await expect(dialog.getByRole("heading", { level: 1 })).toHaveText(previous);
  await expect(field(page, "Заголовок слайда")).toHaveValue("Новый заголовок");
  await select.selectOption("10");
  await dialog.getByRole("button", { name: /Версия 2 / }).click();
  await expect(select).toHaveValue("10");
  await dialog.getByRole("button", { name: /Версия 1 / }).click();
  await dialog.getByRole("button", { name: "Открыть копию" }).click();
  await expect(field(page, "Название лекции")).toHaveValue(name + " · v1");
  await page.locator(".slide-mini").nth(4).click();
  await expect(field(page, "Заголовок слайда")).toHaveValue(previous);
  await btn(page, "Сохранить").click();
  await expect(page.locator(".studio-state")).toHaveText("На сервере · v1");
  await page.reload();
  await expect(field(page, "Название лекции")).toHaveValue(name + " · v1");
  await btn(page, "Лекции").click();
  const list = page
    .locator(".studio-lists section")
    .last()
    .locator(".studio-item")
    .filter({ hasText: name });
  await expect(list).toHaveCount(2);
  await expect(list.filter({ hasNotText: "· v1" })).toContainText("Версия 2");
});

test("publish a mixed course, recover a lost acknowledgement and keep drafts out of the student program", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  const suffix = randomUUID().slice(0, 8);
  const name = "Квантовые состояния в одномерной потенциальной яме " + suffix;
  const deck = "Практикум " + suffix;
  await page.goto("./#author");
  await field(page, "Название лекции").fill(deck);
  await field(page, "Заголовок слайда").fill(deck);
  await btn(page, "Публикация").click();
  await btn(page, "Опубликовать").click();
  await login(page);
  await page.getByRole("link", { name: "Добавить в курс" }).click();
  await btn(page, "Создать курс").click();
  const list = page.locator(".course-sequence li");
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText(deck);
  await field(page, "Название курса").fill(name);
  const search = page.getByRole("searchbox", { name: "Поиск материалов" });
  await btn(page, "Лекции").click();
  await search.fill("шредингер уравнение");
  const result = page.locator(".resource-entry");
  await expect(result).toHaveCount(1);
  await result.click();
  await btn(page, "Поднять материал 2").click();
  await search.fill("");
  await btn(page, "Тесты").click();
  const title = await result.first().locator("b").innerText();
  await result.first().click();
  await expect(list).toHaveCount(3);
  await expect(list.nth(1)).toContainText(deck);
  await expect(list.nth(2)).toContainText(title);
  await page.reload();
  await page
    .locator(".course-draft .studio-item")
    .filter({ hasText: name })
    .click();
  await expect(list).toHaveCount(3);
  let receipts = 0;
  await page.route("**/api/slides/editor-courses/*", async (route) => {
    if (route.request().method() === "PUT" && !receipts) {
      const result = await route.fetch();
      expect(result.status()).toBe(200);
      receipts++;
      await route.abort("failed");
    } else await route.continue();
  });
  await page.setViewportSize({ width: 320, height: 640 });
  await page
    .locator(".course-builder")
    .evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(field(page, "Название курса")).not.toBeInViewport();
  await btn(page, "Опубликовать").click();
  await expect(
    page.getByText("Курс опубликован", { exact: true }),
  ).toBeVisible();
  expect(receipts).toBe(1);
  await expect(btn(page, "Обновить публикацию")).toBeDisabled();
  await expect(btn(page, "Скопировать ссылку")).toBeInViewport();
  await expect(
    page.getByRole("link", { name: /Открыть курс · v1/ }),
  ).toBeInViewport();
  const href = await page
    .getByRole("link", { name: /Открыть курс · v1/ })
    .getAttribute("href");
  expect(href).toMatch(/^#course\//);
  const url = new URL(href!, baseURL).href;
  await checkSharing(page, "Адрес курса", url);
  await page.setViewportSize({ width: 1280, height: 720 });
  const id = href!.slice("#course/".length);
  const student = await browser.newPage({
    viewport: { width: 375, height: 720 },
  });
  try {
    await student.goto(baseURL + "#course");
    await student.getByRole("link", { name: new RegExp(name) }).click();
    await expect(student).toHaveURL(url);
    const items = student.locator(".course-order a");
    await expect(items).toHaveCount(3);
    await expect(items.first()).toContainText("Уравнение Шрёдингера");
    await expect(items.nth(1)).toContainText(deck);
    await expect(items.nth(2)).toContainText(title);
    for (const i of [0, 1, 2]) {
      await items.nth(i).click();
      await expect(student.locator(".slide-paper")).toBeVisible();
      await student
        .locator(".studio-bar")
        .getByRole("button", { name: "К курсу" })
        .click();
      await expect(student).toHaveURL(url);
    }
    await btn(page, "Убрать материал 3").click();
    await field(page, "Название курса").fill("Другое название " + suffix);
    await btn(page, "Сохранить").click();
    await expect(
      page.getByText("Курс сохранён", { exact: true }),
    ).toBeVisible();
    await student.reload();
    await expect(
      student.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await expect(items).toHaveCount(3);
    await btn(page, "Обновить публикацию").click();
    await expect(
      page.getByRole("link", { name: /Открыть курс · v3/ }),
    ).toBeVisible();
    await student.reload();
    await expect(items).toHaveCount(2);
    await page.goto("./#author");
    await expect(field(page, "Название лекции")).toHaveValue(deck);
    await btn(page, "Публикация").click();
    await btn(page, "Снять с публикации").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await student.reload();
    await expect(items).toHaveCount(1);
    await page.goto("./#manage");
    await page
      .locator(".studio-item")
      .filter({ hasText: "Другое название " + suffix })
      .click();
    await expect(btn(page, "Обновить публикацию")).toBeDisabled();
    page.once("dialog", (dialog) => dialog.accept());
    await btn(page, "Снять с публикации").click();
    await expect(
      page.getByText("Публикация снята", { exact: true }),
    ).toBeVisible();
    expect((await request.get("./api/slides/courses/" + id)).status()).toBe(
      404,
    );
    await btn(page, "Версии").click();
    const history = page.getByRole("dialog", { name: "Версии курса" });
    const stamps = history.locator(".version-list .studio-item");
    await expect(stamps).toHaveCount(4);
    const checkTimestamps = async () => {
      expect(
        await stamps.evaluateAll((rows) =>
          rows.every((r) => r.scrollWidth <= r.clientWidth + 1),
        ),
      ).toBe(true);
    };
    await checkTimestamps();
    await page.setViewportSize({ width: 320, height: 680 });
    await checkTimestamps();
    await history.getByRole("button", { name: /^Версия 1 / }).click();
    await expect(history.getByRole("listitem")).toHaveCount(3);
    await expect(
      history.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await btn(page, "Вернуть в черновик").click();
    await expect(list).toHaveCount(3);
    await expect(field(page, "Название курса")).toHaveValue(name);
    await expect(btn(page, "Сохранить")).toBeInViewport();
    await btn(page, "Сохранить").click();
    await expect(page.locator(".studio-state")).toHaveText("Курс сохранён");
    expect((await request.get("./api/slides/courses/" + id)).status()).toBe(
      404,
    );
    await btn(page, "Версии").click();
    await history.getByRole("button", { name: /^Версия 3 / }).click();
    await btn(page, "Открыть копию").click();
    await expect(list).toHaveCount(2);
    await expect(field(page, "Название курса")).toHaveValue(
      "Другое название " + suffix + " · v3",
    );
    await expect(page.locator(".studio-state")).toHaveText("На устройстве");
  } finally {
    await student.close();
  }
});

test("two teachers changing a program can keep both versions without overwriting", async ({
  page,
  browser,
  baseURL,
}) => {
  const name = "Физика " + randomUUID().slice(0, 8);
  await page.goto("./#manage");
  await login(page);
  await btn(page, "Создать курс").click();
  await field(page, "Название курса").fill(name);
  await btn(page, "Лекции").click();
  await page.locator(".resource-entry").first().click();
  await btn(page, "Сохранить").click();
  await expect(page.getByText("Курс сохранён", { exact: true })).toBeVisible();
  const other = await browser.newPage({
    viewport: { width: 375, height: 720 },
  });
  try {
    await other.goto(baseURL + "#manage");
    await login(other);
    await other.locator(".studio-item").filter({ hasText: name }).click();
    await field(other, "Название курса").fill(name + " Б");
    await field(page, "Название курса").fill(name + " А");
    await btn(page, "Сохранить").click();
    await expect(
      page.getByText("Курс сохранён", { exact: true }),
    ).toBeVisible();
    await expect(btn(other, "Сохранить")).toBeInViewport();
    await other
      .locator(".course-builder")
      .evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(field(other, "Название курса")).not.toBeInViewport();
    await btn(other, "Сохранить").click();
    await expect(other.getByRole("alert")).toContainText("Курс уже изменился");
    await expect(btn(other, "Сохранить копию")).toBeInViewport();
    await btn(other, "Сохранить копию").click();
    await expect(
      other.getByText("Курс сохранён", { exact: true }),
    ).toBeVisible();
    await btn(other, "Мои курсы").click();
    const items = other.locator(".studio-item").filter({ hasText: name });
    await expect(items).toHaveCount(2);
    await expect(items.filter({ hasText: name + " А" })).toHaveCount(1);
    await expect(items.filter({ hasText: name + " Б · копия" })).toHaveCount(1);
  } finally {
    await other.close();
  }
});
