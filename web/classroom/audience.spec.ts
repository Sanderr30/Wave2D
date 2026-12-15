import { test, expect, type Page } from "@playwright/test";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { localRole } from "../tests/localRole";
import { reloadTest } from "../tests/reloadTest";
import { scan } from "../tests/scan";
import { gif } from "../tests/imageFixtures";
import { atomicDeck } from "../src/platform/slides/atomicDeck";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const toggle = (page: Page) =>
  page.getByRole("switch", { name: "Демо для аудитории" });
const reveal = "Закрыть голосование и показать ответ";
const prompt = "Как изменится поле в центре соленоида, если удвоить силу тока?";
async function create(host: Page) {
  await localRole(host);
  await host.setViewportSize({ width: 1280, height: 720 });
  const name = "Соленоид " + randomUUID().slice(0, 7);
  const slides = [
    {
      id: "field",
      kind: "question",
      title: prompt,
      options: [
        "Уменьшится вдвое",
        "Увеличится вдвое",
        "Не изменится",
        "Увеличится вчетверо",
      ],
      correct: 1,
      experiment: "solenoid",
      explanation: "В вакууме B пропорционально току при неизменной геометрии.",
    },
    {
      id: "axis",
      kind: "question",
      title:
        "Что будет с направлением поля, если изменить направление тока на противоположное?",
      options: ["Сохранится", "Сменится на противоположное"],
      correct: 1,
    },
  ];
  await host.goto("./#author");
  await button(host, "Материалы").click();
  await host
    .locator('.studio-dialog input[type="file"]')
    .setInputFiles({
      name: "lecture.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({ version: 1, deck: { title: name, slides } }),
      ),
    });
  await expect(host.getByLabel("Название лекции", { exact: true })).toHaveValue(
    name,
  );
  await host.locator(".slide-mini").nth(1).click();
  await button(host, "Картинка").click();
  await host
    .locator('.studio-dialog input[type="file"]')
    .setInputFiles({ name: "two.gif", mimeType: "image/gif", buffer: gif });
  await host
    .getByLabel("Описание", { exact: true })
    .fill("Иллюстрация к заданию");
  await button(host, "Вставить").click();
  await host.locator(".slide-mini").first().click();
  await button(host, "Опубликовать").click();
  await host
    .getByRole("dialog")
    .getByRole("button", { name: /^Опубликовать/ })
    .click();
  const link = host.locator('dialog a[href*="#deck/"]');
  await expect(link).toBeVisible();
  const url = (await link.getAttribute("href"))!;
  await button(host, "Открыть показ").click();
  await expect(button(host, "Показать QR")).toBeVisible();
  return url;
}

async function enableDemo(host: Page) {
  await button(host, "Аккаунт").click();
  await expect(toggle(host)).not.toBeChecked();
  await toggle(host).click();
  await expect(toggle(host)).toBeChecked();
  await host.keyboard.press("Escape");
}

async function answer(p: Page, index: number) {
  await p.getByRole("radio").nth(index).check();
  await button(p, "Отправить ответ").click();
  await expect(p.getByText("Ответ принят.")).toBeVisible();
}

async function report(page: Page) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    button(page, "Скачать результаты").click(),
  ]);
  return (await readFile(await file.path(), "utf8")).trim().split("\r\n");
}

test("a projector demo admits two phones with distinct ISUs, releases media per round and exports an accurate roster", async ({
  page: host,
  browser,
  request,
  baseURL,
}) => {
  const url = await create(host);
  await enableDemo(host);
  await button(host, "Показать QR").click();
  await expect(host.locator(".room-invitation .demo-badge")).toBeVisible();
  const address = await scan(host);
  const room = address.split("#classroom/")[1].split("/")[0];
  const id = createHash("sha256").update(gif).digest("hex");
  await expect(host.locator(".room-option")).toHaveCount(4);
  await expect(host.locator(".poll-experiment")).toHaveCount(0);
  for (const [width, height] of [
    [1280, 720],
    [1366, 768],
    [1024, 600],
  ]) {
    await host.setViewportSize({ width, height });
    await expect(button(host, reveal)).toBeInViewport({ ratio: 0.99 });
    await expect(host.locator(".room-option").last()).toBeInViewport({
      ratio: 0.99,
    });
    expect(await scan(host)).toBe(address);
  }
  await host.setViewportSize({ width: 1280, height: 720 });
  await host.locator(".room-model-toggle").click();
  await expect(host.locator(".poll-experiment")).toBeVisible();
  await host.locator(".room-model-toggle").click();
  const a = await browser.newPage({
    baseURL,
    viewport: { width: 320, height: 640 },
  });
  const b = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
  });
  try {
    await localRole(b, "student");
    await b.goto(url);
    await expect(b.getByText(/Задания открываются на занятии/)).toBeVisible();
    await expect(button(b, "Показать QR")).toHaveCount(0);
    expect(
      (
        await request.post("./api/slides/media/read", {
          data: { id, deck: url.split("#deck/")[1] },
        })
      ).status(),
    ).toBe(404);
    for (const [index, student] of [a, b].entries()) {
      await student.goto(address);
      await expect(button(student, "Войти как студент")).toBeInViewport();
      await expect(student.getByText(prompt)).toHaveCount(0);
      await expect(student.getByRole("radio")).toHaveCount(0);
      await expect(student.locator(".room-demo-profile")).toHaveCount(0);
      await button(student, "Войти как студент").click();
      await expect(student.locator(".room-demo-profile")).toHaveText(
        "Студент · Учебный ИСУ " + (900001 + index),
      );
      await expect(student.getByRole("radio")).toHaveCount(4);
      await expect(student.getByText(prompt)).toBeVisible();
      await expect(button(student, reveal)).toHaveCount(0);
      await expect(button(student, "Скачать результаты")).toHaveCount(0);
      await expect(student.locator(".room-board")).not.toContainText(
        String(900002 - index),
      );
      await answer(student, index);
    }
    await expect(host.locator(".vote-count")).toHaveText(["1", "1", "0", "0"]);
    await reloadTest(a);
    await expect(a.locator(".room-demo-profile")).toContainText("900001");
    await expect(a.getByText("Ответ принят.")).toBeVisible();
    expect(
      (
        await request.post("./api/slides/media/read", { data: { room, id } })
      ).status(),
    ).toBe(404);
    await button(host, reveal).click();
    await expect(b.locator(".quiz-explanation")).toContainText("Верно.");
    await expect(a.locator(".quiz-explanation")).toContainText("Неверно.");
    await button(host, "Начать следующий вопрос").click();
    for (const student of [a, b]) {
      const img = student.getByRole("img", { name: "Иллюстрация к заданию" });
      await expect(img).toBeVisible();
      await img.click();
      await button(student, "Закрыть изображение").click();
      await expect(student.getByRole("radio")).toHaveCount(2);
      await expect(student.locator("input:checked")).toHaveCount(0);
    }
    await answer(a, 1);
    await expect(host.locator(".vote-count")).toHaveText(["0", "1"]);
    await button(host, reveal).click();
    const csv = await report(host);
    expect(csv).toHaveLength(5);
    expect(csv[0]).toContain("Номер ИСУ");
    expect(csv[1]).toMatch(/"900001";.*"Неверно";"Демо"$/);
    expect(csv[2]).toMatch(/"900002";.*"Верно";"Демо"$/);
    expect(csv[3]).toMatch(/"900001";.*"Верно";"Демо"$/);
    expect(csv[4]).toMatch(/"900002";.*"Нет ответа";"Демо"$/);
    await reloadTest(host);
    await expect(button(host, "Скачать результаты")).toBeVisible();
    expect(await report(host)).toEqual(csv);
  } finally {
    await a.close();
    await b.close();
  }
});

test("standard QR keeps an anonymous phone anonymous and marks a signed-in classroom profile as a demo", async ({
  page: host,
  browser,
  baseURL,
}) => {
  await localRole(host, "admin");
  await host.goto("./#author");
  await host.locator(".slide-mini").nth(3).click();
  await button(host, "Показ").click();
  await button(host, "Показать QR").click();
  const url = await scan(host);
  await expect(host.locator(".room-invitation .demo-badge")).toHaveCount(0);
  const guest = await browser.newPage({ baseURL });
  const student = await browser.newPage({ baseURL });
  try {
    await localRole(student, "student");
    for (const page of [guest, student]) {
      await page.goto(url);
      await expect(button(page, "Войти как студент")).toHaveCount(0);
      await answer(page, 0);
    }
    await expect(guest.locator(".room-demo-profile")).toHaveCount(0);
    await expect(student.locator(".room-demo-profile")).toContainText("900002");
    await expect(host.locator(".vote-count").first()).toHaveText("2");
    await button(host, reveal).click();
    const csv = await report(host);
    expect(csv).toHaveLength(3);
    expect(csv[1]).toMatch(/^"1";"";.*"Гость"$/);
    expect(csv[2]).toMatch(/^"2";"900002";.*"Демо"$/);
  } finally {
    await guest.close();
    await student.close();
  }
});

test("changing audience mode after a lost response starts a new vote once", async ({
  page: host,
}) => {
  await localRole(host, "admin");
  await host.goto("./#author");
  await host.locator(".slide-mini").nth(3).click();
  await button(host, "Показ").click();
  const ids: string[] = [];
  await host.route("**/api/slides/rooms", async (route) => {
    ids.push(route.request().postDataJSON().requestId);
    if (ids.length <= 2) {
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      await route.abort("connectionfailed");
    } else await route.continue();
  });
  await button(host, "Показать QR").click();
  await expect(button(host, "Открыть голосование")).toBeEnabled();
  await host.keyboard.press("Escape");
  await enableDemo(host);
  await button(host, "Показать QR").click();
  await expect(button(host, "Открыть голосование")).toBeEnabled();
  await button(host, "Открыть голосование").click();
  await expect(host.locator(".room-invitation .demo-badge")).toBeVisible();
  expect(ids).toHaveLength(3);
  expect(ids[0]).not.toBe(ids[1]);
  expect(ids[1]).toBe(ids[2]);
});

test("adjacent built-in QR slides keep one roster and invitation", async ({
  page: host,
  browser,
  baseURL,
}) => {
  await localRole(host, "teacher");
  const first = atomicDeck(1).slides.findIndex(
    (slide) => slide.visual === "12/audience/measure-filter",
  );
  expect(first).toBeGreaterThanOrEqual(0);
  await host.goto("./#show/atomic-1/" + first);
  await enableDemo(host);
  await button(host, "Показать QR").click();
  const link = host.getByRole("link", { name: "Ссылка для участников" });
  const address = await scan(host);
  await expect(link).toHaveAttribute("href", address);
  const student = await browser.newPage({ baseURL });
  try {
    await student.goto(address);
    await button(student, "Войти как студент").click();
    await answer(student, 0);
    await expect(host.getByText("Участников: 1 · Ответов: 1")).toBeVisible();
    await button(host, reveal).click();
    await expect(button(host, "Скачать результаты")).toBeVisible();
    await button(host, "Далее").click();
    await expect
      .poll(() => new URL(host.url()).hash)
      .toBe("#show/atomic-1/" + (first + 1));
    await expect(link).toHaveAttribute("href", address);
    await expect(host.getByLabel("Следующее задание")).toHaveValue(
      "measure-symmetry",
    );
    await button(host, "Начать следующий вопрос").click();
    await expect(
      student.getByText(/При каком угле среднего поляризатора/),
    ).toBeVisible();
    await expect(host.getByText("Участников: 1 · Ответов: 0")).toBeVisible();
    await reloadTest(host);
    await expect(link).toHaveAttribute("href", address);
    await expect(host.locator(".room-state")).toContainText("Задание 2");
    expect(await scan(host)).toBe(address);
    await answer(student, 2);
    await expect(host.getByText("Участников: 1 · Ответов: 1")).toBeVisible();
    await button(host, reveal).click();
    const rows = await report(host);
    expect(rows).toHaveLength(3);
    for (const line of rows.slice(1))
      expect(line).toMatch(/"900001";.*"Верно";"Демо"$/);
  } finally {
    await student.close();
  }
});
