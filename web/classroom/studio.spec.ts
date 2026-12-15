import { reloadTest } from "../tests/reloadTest";
import { localRole } from "../tests/localRole";
test.beforeEach(async ({ page }) => localRole(page, "admin"));
import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import jsQR from "jsqr";

const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });

async function checkSharing(page: Page, name: string, address: string) {
  // Simulate an HTTP classroom LAN and a denied clipboard permission without
  // touching the clipboard of the developer running the test.
  await page.evaluate((missing) => {
    document.execCommand = () => false;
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

// A lecturer can use the same content in two different material types.
// Exercise QR on a lecture. Only tests can have a self-check attempt.
async function polarizerLecture(host: Page, path = "./#author") {
  const res = await host.request.get(
    "./api/slides/practice/polarizers/template",
    { headers: { "X-Wave2D-Demo": "admin" } },
  );
  expect(res.ok()).toBe(true);
  const { title, slides } = await res.json();
  await host.goto(path);
  await btn(host, "Материалы").click();
  await host.locator('.studio-dialog input[type="file"]').setInputFiles({
    name: "polarizers.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ version: 1, deck: { title, slides } }),
    ),
  });
  await expect(field(host, "Название лекции")).toHaveValue(title);
}

test("a QR decoded from the published lecture works, reload never projects the key and the guest sees no questions", async ({
  page: host,
  browser,
  baseURL,
  request,
}) => {
  const name = "QR " + randomUUID().slice(0, 8);
  await host.setViewportSize({ width: 1024, height: 600 });
  await polarizerLecture(host, "./?from=teacher#author");
  await field(host, "Название лекции").fill(name);
  await expect(btn(host, "Показать QR")).toHaveCount(0);
  await btn(host, "Текст").click();
  await field(host, "Текст слайда").fill("Три поляризатора");
  await btn(host, "Текст").click();
  await field(host, "Текст · блок 1").fill("**Идеальные** фильтры");
  await btn(host, "Формула").click();
  await field(host, "Формула").fill("I_0");
  await btn(host, "Формула").click();
  await field(host, "Формула · блок 2").fill(String.raw`\theta = 45^\circ`);
  await btn(host, "Опубликовать").click();
  await host
    .getByRole("dialog")
    .getByRole("button", { name: /^Опубликовать/ })
    .click();

  const link = host.locator('dialog a[href*="#deck/"]');
  await expect(link).toBeVisible();
  const url = (await link.getAttribute("href"))!;
  expect(url.split("#")[0]).toBe(baseURL);
  await checkSharing(host, "Адрес презентации", url);
  const id = url.split("#deck/")[1];
  await btn(host, "Открыть показ").click();
  await expect(btn(host, "Показать QR")).toBeInViewport();
  await btn(host, "Показать QR").click();
  await expect(btn(host, "Открыть голосование")).toHaveCount(0);
  const address = await scan(host);
  expect(address).toMatch(/#classroom\/[0-9A-F]{6}\/lecture$/);
  expect(address.split("#")[0]).toBe(baseURL);
  expect(host.url()).toContain("#deck/" + id);
  expect(host.url()).not.toContain("projector");
  await expect(
    host.getByRole("link", { name: "Ссылка для участников" }),
  ).toHaveAttribute("href", address);
  await checkSharing(host, "Адрес задания", address);
  const guest = await browser.newPage({
    viewport: { width: 360, height: 690 },
  });
  const student = await browser.newPage({
    viewport: { width: 390, height: 760 },
  });
  try {
    await guest.goto(url);
    const remote = await (
      await request.get("./api/slides/public/" + id)
    ).json();
    expect(remote.deck.slides).toEqual([]);
    expect(remote.questions || 0).toBe(0);
    await expect(
      guest.getByText("Задания открываются на занятии по QR-коду."),
    ).toBeVisible();
    await expect(btn(guest, "Показать QR")).toHaveCount(0);
    await expect(guest.getByRole("radio")).toHaveCount(0);
    await student.goto(address);
    await expect(student.locator(".room-prompt strong")).toHaveText(
      "Идеальные",
    );
    await expect(student.locator(".room-prompt .katex")).toHaveCount(2);
    await expect(student.getByRole("radio")).toHaveCount(2);
    await expect(student.getByRole("radio").first()).toBeEnabled();
    await expect(
      student.locator(".vote-count,.quiz-explanation,.teacher-controls"),
    ).toHaveCount(0);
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
    await btn(host, "Закрыть голосование и показать ответ").click();
    await expect(student.locator(".quiz-explanation")).toContainText("Верно.");
    await expect(btn(host, "Начать следующий вопрос")).toBeInViewport();
    await guest.reload();
    await expect(
      guest.getByText("Задания открываются на занятии по QR-коду."),
    ).toBeVisible();
    await expect(guest.getByRole("radio")).toHaveCount(0);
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
  await page.goto("./#author");
  await btn(page, "Материалы").click();
  await btn(page, "Новая лекция").click();
  await btn(page, "Общая физика").click();
  await page
    .getByRole("button", { name: /^Магнитное поле · Общая физика/ })
    .click();
  await expect(page).toHaveURL(/#author$/);
  await expect(page.locator(".slide-mini")).toHaveCount(16);
  await field(page, "Название лекции").fill(name);
  await btn(page, "Сохранить").click();

  await expect(page.locator(".studio-state")).toHaveAttribute(
    "data-revision",
    "1",
  );
  await page.locator(".slide-mini").nth(4).click();
  const previous = await field(page, "Заголовок слайда").inputValue();
  await field(page, "Заголовок слайда").fill("Новый заголовок");
  await btn(page, "Сохранить").click();
  await expect(page.locator(".studio-state")).toHaveAttribute(
    "data-revision",
    "2",
  );
  await btn(page, "Версии").click();
  const dialog = page.getByRole("dialog");
  const select = dialog.getByRole("combobox", { name: "Слайд версии" });
  await expect(select).toHaveValue("4");
  await expect(dialog.getByRole("heading", { level: 1 })).toHaveText(
    "Новый заголовок",
  );
  await dialog.locator('.version-list [data-revision="1"]').click();
  await expect(dialog.getByRole("heading", { level: 1 })).toHaveText(previous);
  await expect(field(page, "Заголовок слайда")).toHaveValue("Новый заголовок");
  await select.selectOption("10");
  await dialog.locator('.version-list [data-revision="2"]').click();
  await expect(select).toHaveValue("10");
  await dialog.locator('.version-list [data-revision="1"]').click();
  await dialog.getByRole("button", { name: "Открыть копию" }).click();
  await expect(field(page, "Название лекции")).toHaveValue(name + " · v1");
  await page.locator(".slide-mini").nth(4).click();
  await expect(field(page, "Заголовок слайда")).toHaveValue(previous);
  await btn(page, "Сохранить").click();
  await expect(page.locator(".studio-state")).toHaveAttribute(
    "data-revision",
    "1",
  );
  await page.reload();
  await expect(field(page, "Название лекции")).toHaveValue(name + " · v1");
  await btn(page, "Материалы").click();
  const list = page
    .locator(".studio-lists section")
    .last()
    .locator(".studio-item")
    .filter({ hasText: name });
  await expect(list).toHaveCount(2);
  await expect(list.filter({ hasNotText: "· v1" })).toContainText("Черновик");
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
  await btn(page, "Опубликовать").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Опубликовать/ })
    .click();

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
  const schrodinger = result.filter({ hasText: "Общая физика" });
  await expect(schrodinger).toHaveCount(1);
  await schrodinger.click();
  await btn(page, "Поднять материал 2").click();
  await search.fill("");
  await btn(page, "Тесты").click();
  const practice = result.filter({ hasText: "Третий поляризатор" }).last();
  const title = await practice.locator("b").innerText();
  await practice.click();
  await expect(list).toHaveCount(3);
  await expect(list.nth(1)).toContainText(deck);
  await expect(list.nth(2)).toContainText(title);
  const assign = list.nth(1).getByRole("button", { name: /Тесты к лекции/ });
  await assign.click();
  await page
    .getByRole("checkbox", { name: /Третий поляризатор.*В курсе/ })
    .check();
  await btn(page, "Применить · 1").click();
  await page.reload();
  await page
    .locator(".course-draft .studio-item")
    .filter({ hasText: name })
    .click();
  await expect(list).toHaveCount(3);
  await expect(assign).toContainText(title);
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
    const items = student.locator(".course-materials a");
    await expect(items).toHaveCount(2);
    await expect(items.first()).toContainText("Уравнение Шрёдингера");
    await expect(items.nth(1)).toContainText(deck);
    for (const i of [0, 1]) {
      await items.nth(i).click();
      if (i) {
        const plan = student.url();
        await student
          .locator(".plan-tests a")
          .filter({ hasText: title })
          .click();
        await student.getByRole("link", { name: "К лекции" }).click();
        await expect(student).toHaveURL(plan);
      }
      await student.getByRole("link", { name: "Запустить" }).click();
      await expect(student.locator(".slide-paper")).toBeVisible();
      await btn(student, i ? "К курсу" : "К плану").click();
      if (!i) await student.getByRole("link", { name: "К программе" }).click();
      await expect(student).toHaveURL(url);
    }
    const tests = student
      .locator(".course-tabs a")
      .filter({ hasText: "Тесты" });
    await tests.click();
    await expect(items).toHaveCount(1);
    await expect(items).toContainText(title);
    await items.first().click();
    await btn(student, "Начать тест").click();
    await expect(student.locator(".slide-paper")).toBeVisible();
    await btn(student, "К курсу").click();
    await expect(student).toHaveURL(url + "?tab=tests");
    page.once("dialog", (dialog) => dialog.dismiss());
    await btn(page, "Убрать материал 3").click();
    await expect(list).toHaveCount(3);
    await expect(assign).toContainText(title);
    page.once("dialog", (dialog) => dialog.accept());
    await btn(page, "Убрать материал 3").click();
    await expect(assign).toContainText("Добавить тест");
    await field(page, "Название курса").fill("Другое название " + suffix);
    await btn(page, "Сохранить").click();
    await expect(
      page.getByText("Курс сохранён", { exact: true }),
    ).toBeVisible();
    await student.reload();
    await expect(
      student.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await expect(items).toHaveCount(1);
    await expect(items).toContainText(title);
    await btn(page, "Обновить публикацию").click();
    await expect(
      page.getByRole("link", { name: /Открыть курс · v3/ }),
    ).toBeVisible();
    await student.reload();
    await expect(items).toHaveCount(2);
    await page.goto("./#author");
    await expect(field(page, "Название лекции")).toHaveValue(deck);
    await btn(page, "Публикация").click();
    await btn(page, "Скрыть от студентов").click();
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
    await expect(history.locator(".version-preview small")).toContainText(
      title,
    );
    await expect(
      history.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await btn(page, "Вернуть в черновик").click();
    await expect(list).toHaveCount(3);
    await expect(assign).toContainText(title);
    await expect(field(page, "Название курса")).toHaveValue(name);
    await expect(btn(page, "Сохранить")).toBeInViewport();
    await btn(page, "Сохранить").click();
    await expect(page.locator(".studio-state")).toHaveText("Черновик сохранён");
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
    await localRole(other);
    await other.goto(baseURL + "#manage");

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

test("an experiment belongs to a question through save, deletion of an older version and the scanned QR", async ({
  page,
  browser,
}) => {
  await page.goto("./#author");
  await page.getByRole("button", { name: /^Слайд 4\./ }).click();
  await btn(page, "Опыт").click();
  await expect(btn(page, "На этот слайд")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByLabel("Поиск опыта").fill("пружина");
  await page
    .locator(".model-card")
    .filter({ hasText: "Гармонический осциллятор" })
    .first()
    .click();
  await expect(page.locator(".slide-mini")).toHaveCount(4);
  const exp = page.locator("[data-block=model]");
  await exp.hover();
  await btn(page, "Заполнить свободное место · Опыт").click();
  await expect(exp).toHaveClass(/filled/);
  const mass = page.getByRole("slider", { name: "Масса", exact: true });
  await mass.fill("2");
  await btn(page, "Сохранить").click();

  const status = page.locator(".studio-state");
  await expect(status).toHaveAttribute("data-revision", "1");
  await mass.fill("4");
  await btn(page, "Сохранить").click();
  await expect(status).toHaveAttribute("data-revision", "2");
  await page.reload();
  await expect(exp).toHaveClass(/filled/);
  await expect(mass).toHaveValue("4");
  await btn(page, "Версии").click();
  const list = page.locator("dialog .version-list button");
  await expect(list).toHaveCount(2);
  await expect(btn(page, "Удалить версию")).toHaveCount(0);
  await list.last().click();
  await btn(page, "Удалить версию").click();
  await btn(page, "Отмена").click();
  await expect(list).toHaveCount(2);
  await btn(page, "Удалить версию").click();
  await page.route("**/api/slides/editor/*/1", async (route) => {
    if (route.request().method() === "DELETE") {
      await route.fetch();
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await btn(page, "Удалить навсегда").click();
  await expect(list).toHaveCount(1);
  await expect(list).toHaveAttribute("data-revision", "2");
  await btn(page, "Закрыть").click();
  await expect(btn(page, "Показать QR")).toHaveCount(0);
  await btn(page, "Показ").click();
  await btn(page, "Показать QR").click();
  const address = await scan(page);
  const guest = await browser.newPage({
    viewport: { width: 360, height: 740 },
  });
  try {
    await guest.goto(address);
    await btn(guest, "Участвовать").click();
    const remote = guest.getByRole("slider", { name: "Масса", exact: true });
    await expect(remote).toHaveValue("4");
    await remote.fill("1");
    await expect(guest.getByRole("radio")).toHaveCount(4);
    await guest.getByRole("radio").first().check();
    await btn(guest, "Отправить ответ").click();
    await expect(guest.getByText("Ответ принят.")).toBeVisible();
    await expect(page.locator(".vote-count")).toHaveText(["1", "0", "0", "0"]);
    expect(
      await guest
        .locator("body")
        .evaluate((el) => el.scrollWidth <= window.innerWidth + 1),
    ).toBeTruthy();
  } finally {
    await guest.close();
  }
});

test("creation keeps a new course selected through a template, reload, publication and grading", async ({
  page,
  browser,
  baseURL,
}) => {
  const suffix = randomUUID().slice(0, 7);
  const course = "Оптика " + suffix,
    testName = "Контроль света " + suffix;
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("./#manage");

  await btn(page, "Создать курс").click();
  await field(page, "Название курса").fill(course);
  await btn(page, "Лекции").click();
  await page
    .locator(".resource-entry")
    .filter({ hasText: "Поляризация света и фазовые пластинки" })
    .click();
  await btn(page, "Опыты").click();
  await page
    .locator(".resource-entry")
    .filter({ hasText: "Закон Малюса" })
    .first()
    .click();
  await btn(page, "Новый тест").click();
  const dialog = page.getByRole("dialog", { name: "Новый тест" });
  await expect(dialog.getByRole("button", { name: course })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await dialog.getByRole("button", { name: "Все шаблоны" }).click();
  await dialog.getByRole("textbox", { name: "Название теста" }).fill(testName);
  await dialog
    .getByRole("button", { name: /Третий поляризатор · Встроенный тест/ })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(field(page, "Название теста")).toHaveValue(testName);
  await page.reload();
  await expect(field(page, "Название теста")).toHaveValue(testName);
  await btn(page, "Опубликовать").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Опубликовать/ })
    .click();
  await page.getByRole("link", { name: /состав курса/i }).click();
  await expect(field(page, "Название курса")).toHaveValue(course);
  await expect(page.locator(".course-sequence li")).toHaveCount(3);
  await expect(page.locator(".course-sequence li").last()).toContainText(
    testName,
  );
  const pickTests = page.getByRole("button", {
    name: /Тесты к лекции «Поляризация/,
  });
  await page.setViewportSize({ width: 320, height: 640 });
  await pickTests.click();
  const picker = page.getByRole("dialog", { name: "Тесты к лекции" });
  const findTest = picker.getByRole("searchbox");
  await findTest.fill(suffix);
  await picker.getByRole("checkbox", { name: new RegExp(testName) }).check();
  await btn(page, "Отмена").click();
  await expect(pickTests).toContainText("Добавить тест");
  await pickTests.click();
  await picker.getByRole("checkbox", { name: new RegExp(testName) }).check();
  await findTest.fill("третий поляризатор");
  await picker
    .getByRole("checkbox", { name: /Третий поляризатор.*Встроенный тест/ })
    .check();
  await expect(btn(page, "Применить · 2")).toBeInViewport();
  await btn(page, "Применить · 2").click();
  await expect(page.locator(".course-sequence li")).toHaveCount(4);
  await expect(pickTests).toContainText("Тесты · 2");
  await page.setViewportSize({ width: 1280, height: 720 });
  await btn(page, "Опубликовать").click();
  const link = page.getByRole("link", { name: /Открыть курс · v1/ });
  await expect(link).toBeVisible();
  const url = baseURL + (await link.getAttribute("href"))!;
  const reader = await browser.newPage({
    viewport: { width: 375, height: 720 },
  });
  try {
    await reader.goto(url);
    const tabs = reader.locator(".course-tabs a");
    await expect(tabs).toHaveCount(3);
    await reader.locator(".course-materials .lectures").click();
    const plan = reader.url();
    const assignments = reader.locator(".plan-tests a");
    await expect(assignments).toHaveCount(2);
    await expect(assignments.first()).toContainText(testName);
    await assignments.first().click();
    await reader.reload();
    await reader.getByRole("link", { name: "К лекции" }).click();
    await expect(reader).toHaveURL(plan);
    await expect(assignments.last()).toContainText("Третий поляризатор");
    await reader.getByRole("link", { name: "К программе" }).click();
    await tabs.nth(2).click();
    await reader.locator(".course-materials a").click();
    const polarization = reader.getByRole("slider", {
      name: "Доля линейной поляризации",
    });
    await expect(reader.getByRole("heading", { level: 1 })).toHaveText(
      "Закон Малюса",
    );
    const curve = reader.locator(".plot-wrap svg path[fill='none']").first();
    const path = await curve.getAttribute("d");
    await polarization.press("Home");
    await expect(polarization).toHaveValue("0");
    await expect(curve).not.toHaveAttribute("d", path!);
    await reader.getByRole("link", { name: "К опытам курса" }).click();
    await expect(reader).toHaveURL(url + "?tab=experiments");
    await expect(tabs).toHaveCount(3);
    await reader
      .locator(".course-tabs")
      .getByRole("link", { name: /^Тесты/ })
      .click();
    await expect(reader).toHaveURL(url + "?tab=tests");
    await reader
      .locator(".course-materials a")
      .filter({ hasText: testName })
      .click();
    await btn(reader, "Начать тест").click();
    for (const [i, name] of ["Да, I / I₀ = 1/8", "I₀/2", "Ноль"].entries()) {
      if (i) await btn(reader, "Далее").click();
      await reader.getByRole("radio", { name, exact: true }).check();
    }
    await btn(reader, "Завершить тест").click();
    await reloadTest(reader);
    await btn(reader, "Проверить ответы").click();
    await expect(reader.getByText("Верно 3 из 3")).toBeVisible();
    await btn(reader, "К курсу").click();
    await expect(reader).toHaveURL(url + "?tab=tests");
    await expect(reader.locator(".course-materials a")).toHaveCount(2);
    await pickTests.click();
    await picker
      .getByRole("checkbox", { name: new RegExp(testName) })
      .uncheck();
    await btn(page, "Применить · 1").click();
    await expect(page.locator(".course-sequence li")).toHaveCount(4);
    await btn(page, "Обновить публикацию").click();
    await expect(
      page.getByRole("link", { name: /Открыть курс · v2/ }),
    ).toBeVisible();
    await reader.goto(plan);
    await expect(assignments).toHaveCount(1);
    await expect(assignments.first()).toContainText("Третий поляризатор");
    await reader.goto(url + "?tab=tests");
    await expect(reader.locator(".course-materials a")).toHaveCount(2);
  } finally {
    await reader.close();
  }
});

test("mobile program filters keep other rows in place and only obsolete versions can be deleted", async ({
  page,
}) => {
  const name = "Практикум " + randomUUID().slice(0, 7);
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("./#manage");

  await btn(page, "Создать курс").click();
  await field(page, "Название курса").fill(name);
  const lib = page.getByRole("group", { name: "Показать в библиотеке" });
  const filter = async (name: string) =>
    lib.getByRole("button", { name, exact: true }).click();
  const entries = page.locator(".resource-entry");
  await filter("Опыты");
  await entries.nth(0).click();
  const lectures = entries.filter({ hasText: "Общая физика" });
  await filter("Лекции");
  await lectures.nth(0).click();
  await filter("Опыты");
  await entries.nth(1).click();
  await filter("Лекции");
  for (let i = 1; i < 7; i++) await lectures.nth(i).click();
  await btn(page, "К программе").click();
  const list = page.locator(".course-sequence li b");
  await expect(list).toHaveCount(9);
  const original = await list.allTextContents();
  const group = page.getByRole("group", { name: "Состав курса" });
  await btn(page, "Опубликовать").click();
  await expect(
    page.getByRole("link", { name: /Открыть курс · v1/ }),
  ).toBeVisible();
  await group.getByRole("button", { name: /Опыты/ }).click();
  await expect(list).toHaveCount(2);
  await btn(page, "Опустить материал 1").click();
  await expect(list.first()).toHaveText(original[2]);
  await group.getByRole("button", { name: "Все" }).click();
  await expect(list).toHaveText([
    original[2],
    original[1],
    original[0],
    ...original.slice(3),
  ]);
  await btn(page, "Сохранить").click();
  await expect(btn(page, "Сохранить")).toBeDisabled();
  await field(page, "Название курса").fill(name + " — дополнение");
  await btn(page, "Сохранить").click();
  await expect(btn(page, "Сохранить")).toBeDisabled();
  const bar = page.locator(".course-actions");
  expect(await bar.evaluate((el) => el.clientHeight)).toBeLessThan(122);
  expect(
    await bar.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await btn(page, "Версии").click();
  const versions = page.locator(".version-list button");
  await expect(versions).toHaveCount(3);
  await expect(btn(page, "Удалить версию")).toHaveCount(0);
  await versions.last().click();
  await expect(btn(page, "Удалить версию")).toHaveCount(0);
  await expect(page.locator(".version-preview li").first()).toHaveText(
    original[0],
  );
  await versions.nth(1).click();
  await expect(page.locator(".version-preview li").first()).toHaveText(
    original[2],
  );
  await btn(page, "Удалить версию").click();
  await btn(page, "Удалить навсегда").click();
  await expect(versions).toHaveCount(2);
  await btn(page, "Закрыть").click();
  await btn(page, "Версии").click();
  await expect(versions).toHaveCount(2);
  await expect(versions.first()).toContainText("Версия 3");
  await expect(versions.last()).toContainText("Версия 1 · опубликована");
  await btn(page, "Закрыть").click();
  await page.getByRole("link", { name: /Открыть курс · v1/ }).click();
  await expect(btn(page, "Редактировать курс")).toBeVisible();
});

test("a local QR launches from the projector, recovers a lost creation receipt and exports the last answer of every closed round", async ({
  page: host,
  browser,
  request,
}) => {
  await host.setViewportSize({ width: 1180, height: 670 });
  await polarizerLecture(host, "./?projector=private#author");
  await field(host, "Название лекции").fill("Опрос без публикации");
  await btn(host, "Показ").click();
  const writes: string[] = [];
  const creates: string[] = [];
  let firstCode = "";
  host.on("request", (r) => {
    if (r.method() !== "GET" && r.url().includes("/api/slides/editor"))
      writes.push(r.postDataJSON().mode);
  });
  await host.route("**/api/slides/rooms", async (route) => {
    const post = route.request();
    expect(post.headers().authorization).toBeUndefined();
    const payload = post.postDataJSON();
    expect(payload.slides.length).toBe(3);
    expect(
      payload.slides.every((q: { kind: string }) => q.kind === "question"),
    ).toBeTruthy();
    creates.push(payload.requestId);
    if (creates.length === 1) {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      firstCode = (await response.json()).code;
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await btn(host, "Показать QR").click();
  await expect(host.getByRole("dialog").getByRole("alert")).toBeVisible();
  expect(firstCode).toMatch(/^[A-F0-9]{6}$/);
  // Allow the rolling autosave to land between losing the room response
  // and reopening the projector. A retry must reuse the pending request.
  await expect(host).toHaveURL(/(?:\?|&)v=1(?:&|$)/);
  await host.reload();
  await expect(btn(host, "Показать QR")).toBeVisible();
  expect(creates).toHaveLength(1);
  await btn(host, "Показать QR").click();
  const address = await scan(host);
  expect(address.endsWith("#classroom/" + firstCode + "/lecture")).toBeTruthy();
  expect(creates).toHaveLength(2);
  expect(new Set(creates).size).toBe(1);
  expect(writes.every((mode) => mode === "auto")).toBeTruthy();
  await expect(host.getByLabel("Ключ преподавателя")).toHaveCount(0);
  await expect(host.getByLabel("Адрес задания")).toHaveCount(0);
  await expect(btn(host, "Скачать результаты")).toHaveCount(0);
  // No Clipboard API on an HTTP LAN. The selected temporary field must
  // be inside the open modal and contain exactly the public invitation.
  await host.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: undefined,
    });
    document.execCommand = (command: string) => {
      const el = document.activeElement;
      if (
        command !== "copy" ||
        !(el instanceof HTMLTextAreaElement) ||
        !el.closest("dialog[open]")
      )
        return false;
      document.documentElement.dataset.lastCopied = el.value.slice(
        el.selectionStart,
        el.selectionEnd,
      );
      return true;
    };
  });
  await btn(host, "Скопировать ссылку").click();
  await expect(btn(host, "Ссылка скопирована")).toBeVisible();
  await expect(host.locator("html")).toHaveAttribute(
    "data-last-copied",
    address,
  );
  await expect(host.getByLabel("Адрес задания")).toHaveCount(0);
  const guest = await browser.newPage({
    viewport: { width: 320, height: 640 },
  });
  const path = "./api/classroom/rooms/" + firstCode;
  try {
    await guest.goto(address);
    await guest.getByRole("radio").last().check();
    await btn(guest, "Отправить ответ").click();
    await expect(guest.getByText("Ответ принят.")).toBeVisible();
    await guest.getByRole("radio").first().check();
    await btn(guest, "Изменить ответ").click();
    await expect(host.locator(".vote-count")).toHaveText(["1", "0"]);
    await btn(host, "Закрыть голосование и показать ответ").click();
    await expect(btn(host, "Скачать результаты")).toBeInViewport();
    await expect(btn(guest, "Скачать результаты")).toHaveCount(0);
    expect((await request.get(path + "/results")).status()).toBe(403);
    await btn(host, "Начать следующий вопрос").click();
    await expect(guest.locator(".room-heading")).toContainText("Задание 2");
    await guest.getByRole("radio").last().check();
    await btn(guest, "Отправить ответ").click();
    await expect(guest.getByText("Ответ принят.")).toBeVisible();
    await btn(host, "Закрыть голосование и показать ответ").click();
    await expect(host.locator(".room-heading")).toContainText("Разбор");
    await host.reload();
    await expect(host.locator(".room-heading")).toContainText("Задание 2");
    expect(await scan(host)).toBe(address);
    const [download] = await Promise.all([
      host.waitForEvent("download"),
      btn(host, "Скачать результаты").click(),
    ]);
    expect(download.suggestedFilename()).toBe("Wave2D-" + firstCode + ".csv");
    const text = await readFile(await download.path(), "utf8");
    const rows = text.trim().split(/\r?\n/);
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(rows.length).toBe(3);
    expect(rows[0]).toContain("Номер ИСУ");
    expect(rows[1]).toContain('"1";"";"";"1";');
    expect(rows[1]).toContain(';"A";');
    expect(rows[1]).toContain('"Верно"');
    expect(rows[2]).toContain('"1";"";"";"2";');
    expect(rows[2]).toContain('"Неверно"');
    expect(text).not.toMatch(
      /[a-f0-9]{64}|participantToken|teacherToken|clientId/i,
    );
  } finally {
    await guest.close();
  }
});

test("the untouched example returns to the same question and room after an outage until explicitly replaced", async ({
  page,
}) => {
  let created = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/slides/rooms"))
      created++;
  });
  await page.goto("./#author");
  await page.getByRole("button", { name: /^Слайд 4\./ }).click();
  await expect(btn(page, "Показать QR")).toHaveCount(0);
  await btn(page, "Показ").click();
  await btn(page, "Показать QR").click();
  const address = await scan(page);
  const code = address.split("/").at(-2);
  const route = "**/api/classroom/rooms/" + code;
  await page.route(route, (r) =>
    r.fulfill({ status: 503, json: { error: "Технический перерыв" } }),
  );
  await page.reload();
  await expect(btn(page, "Повторить подключение")).toBeVisible();
  await expect(btn(page, "Открыть новую комнату")).toHaveCount(0);
  await btn(page, "Вернуться к заданию").click();
  await expect(page.locator(".slide-counter")).toHaveText(/^4 \/ 4/);
  await expect(page.locator(".editable,.answer-key")).toHaveCount(0);
  await expect(btn(page, "Комната " + code)).toBeVisible();
  await page.unroute(route);
  await btn(page, "Комната " + code).click();
  expect(await scan(page)).toBe(address);
  await btn(page, "Закрыть").click();
  await btn(page, "В редактор").click();
  await page.reload();
  await expect(field(page, "Текст вопроса")).toHaveValue(/увеличить массу/);
  await expect(btn(page, "Показать QR")).toHaveCount(0);
  await btn(page, "Показ").click();
  await page
    .getByRole("button", {
      name: "Комната " + address.split("/").at(-2),
      exact: true,
    })
    .click();
  expect(await scan(page)).toBe(address);
  expect(created).toBe(1);
  const fail = () =>
    page.route(route, (r) =>
      r.fulfill({
        status: 404,
        json: { error: "Комната не найдена или время занятия истекло." },
      }),
    );
  await fail();
  await page.reload();
  await expect(btn(page, "Открыть новую комнату")).toBeVisible();
  await page.unroute(route);
  await btn(page, "Повторить подключение").click();
  expect(await scan(page)).toBe(address);
  await fail();
  await page.reload();
  await btn(page, "Открыть новую комнату").click();
  const fresh = await scan(page);
  expect(fresh).not.toBe(address);
  expect(created).toBe(2);
  await page.reload();
  expect(await scan(page)).toBe(fresh);
  await expect(page.getByLabel("Ключ преподавателя")).toHaveCount(0);
});

test("reopening an unchanged quiz uses its room, an edited draft gets its own question snapshot", async ({
  page,
  context,
}) => {
  await polarizerLecture(page);
  const original = "Какова интенсивность на выходе?";
  const revised = "Сколько света проходит через поляризатор?";
  await field(page, "Текст вопроса").fill(original);
  await expect(btn(page, "Показать QR")).toHaveCount(0);
  await btn(page, "Показ").click();
  await btn(page, "Показать QR").click();
  const address = await scan(page);
  await expect(page.locator(".room-prompt > p").first()).toHaveText(original);
  await btn(page, "Закрыть").click();
  await btn(page, "В редактор").click();
  await expect(btn(page, "Показать QR")).toHaveCount(0);
  await btn(page, "Показ").click();
  await page
    .getByRole("button", {
      name: "Комната " + address.split("/").at(-2),
      exact: true,
    })
    .click();
  expect(await scan(page)).toBe(address);

  const other = await context.newPage();
  try {
    await localRole(other);
    await other.goto("./#author");
    await expect(field(other, "Текст вопроса")).toHaveValue(original);
    await field(other, "Текст вопроса").fill(revised);
    await page.reload();
    await expect(page.locator(".room-prompt > p").first()).toHaveText(original);
    await expect(page.getByText(revised, { exact: true })).toHaveCount(0);
    expect(await scan(page)).toBe(address);
    await btn(page, "В редактор").click();
    await expect(field(page, "Текст вопроса")).toHaveValue(revised);
    await expect(btn(page, "Показать QR")).toHaveCount(0);
    await btn(page, "Показ").click();
    await btn(page, "Показать QR").click();
    expect(await scan(page)).not.toBe(address);
    await expect(page.locator(".room-prompt > p").first()).toHaveText(revised);
  } finally {
    await other.close();
  }
});
