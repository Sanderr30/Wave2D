import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { scan } from "../tests/scan";
import { reloadTest } from "../tests/reloadTest";

const file = fileURLToPath(
  new URL("../../examples/wave2d-defense.json", import.meta.url),
);
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const reveal = "Закрыть голосование и показать ответ";

// Use a disposable installation. One run follows the draft workflow in
// DEFENSE.md. The second publishes a lecture and checks the student view.
for (const mode of ["draft", "published"] as const) {
  test(`defense (${mode}): import, projection, two QR rounds, optics and the two-slit scene`, async ({
    page: host,
    browser,
    baseURL,
    request,
  }) => {
    test.setTimeout(120_000);
    const { deck } = JSON.parse(await readFile(file, "utf8"));
    const status = await (await request.get("./api/slides/status")).json();
    const audience = status.publicURL || baseURL!;
    const errors: string[] = [];
    host.on("pageerror", (e) => errors.push(e.message));
    await host.setViewportSize({ width: 1280, height: 720 });

    if (process.env.WAVE2D_TEST_LAN === "1") {
      expect(status.publicURL).toMatch(
        /^http:\/\/(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/,
      );
      expect(new URL(audience).port).toBe(new URL(baseURL!).port);
      await host.goto(audience + "#course");
      await button(host, "Аккаунт").click();
      await host.getByRole("link", { name: "Вход для ведущего" }).click();
      await expect(host).toHaveURL(baseURL + "#author");
      await host.goto(audience + "#author");
      await expect(host).toHaveURL(baseURL + "#author");
    } else {
      await host.goto("./#author");
    }
    await button(host, "Войти как администратор").click();
    await button(host, "Аккаунт").click();
    await host.getByRole("switch", { name: "Демо для аудитории" }).check();
    await host.keyboard.press("Escape");
    await button(host, "Материалы").click();
    await host.locator('.studio-dialog input[type="file"]').setInputFiles(file);
    await expect(
      host.getByLabel("Название лекции", { exact: true }),
    ).toHaveValue(deck.title);
    await expect(host.locator(".slide-mini")).toHaveCount(10);
    await button(host, "Сохранить").click();
    let published = "";
    if (mode === "draft") {
      await expect(
        host.getByText("Черновик сохранён", { exact: true }),
      ).toBeVisible();
      await host.locator(".slide-mini").first().click();
      await button(host, "Показ").click();
    } else {
      await button(host, "Опубликовать").click();
      await host
        .getByRole("dialog")
        .getByRole("button", { name: /^Опубликовать/ })
        .click();
      const publication = host.locator("dialog a.publication-url");
      await expect(publication).toBeVisible();
      published = (await publication.getAttribute("href"))!;
      expect(published.startsWith(audience + "#deck/")).toBeTruthy();
      await button(host, "Открыть показ").click();
    }

    const slide = async (n: number) => {
      if (n > 1) await button(host, "Далее").click();
      const sheet = host.locator(".slide-paper.presenting");
      await expect(sheet.locator(".slide-title").first()).toHaveText(
        deck.slides[n - 1].title,
      );
      await expect(sheet.locator(".katex-error")).toHaveCount(0);
      await expect(button(host, "Выбрать слайд")).toBeInViewport();
    };
    await slide(1);
    await slide(2);
    const angle = host.getByRole("slider", { name: "Угол анализатора" });
    await angle.fill("90");
    await expect(host.locator(".polar-reading")).toContainText("0.0%");
    await slide(3);
    await button(host, "Показать QR").click();
    const first = await scan(host);
    expect(first.startsWith(audience + "#classroom/")).toBeTruthy();
    await expect(
      host.getByRole("link", { name: "Ссылка для участников" }),
    ).toHaveAttribute("href", first);
    await expect(button(host, reveal)).toBeInViewport({ ratio: 0.99 });

    const phones = await Promise.all(
      [320, 390].map((width) =>
        browser.newPage({
          viewport: { width, height: width === 320 ? 640 : 844 },
        }),
      ),
    );
    const vote = async (round: number, choices: number[]) => {
      for (const [index, p] of phones.entries()) {
        await expect(p.locator(".room-demo-profile")).toContainText(
          String(900001 + index),
        );
        await expect(
          p.getByText(deck.slides[round === 1 ? 2 : 5].title, { exact: true }),
        ).toBeVisible();
        await expect(p.locator(".room-board input:checked")).toHaveCount(0);
        await p.getByRole("radio").nth(choices[index]).check();
        await button(p, "Отправить ответ").click();
        await expect(
          p.getByText("Ответ принят.", { exact: true }),
        ).toBeVisible();
        await expect(button(p, reveal)).toHaveCount(0);
        await expect(button(p, "Скачать результаты")).toHaveCount(0);
        expect(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        ).toBe(true);
      }
      await expect(host.getByText("Участников: 2 · Ответов: 2")).toBeVisible();
      await reloadTest(phones[0]);
      await expect(
        phones[0].getByText("Ответ принят.", { exact: true }),
      ).toBeVisible();
      await button(host, reveal).click();
      for (const [index, p] of phones.entries()) {
        await expect(p.locator(".quiz-explanation")).toContainText(
          index === round - 1 ? "Верно." : "Неверно.",
        );
      }
    };
    try {
      if (published) {
        await phones[0].goto(published);
        await expect(
          phones[0].locator(".slide-paper.presenting"),
        ).toBeVisible();
        await button(phones[0], "Выбрать слайд").click();
        await expect(phones[0].getByRole("dialog")).toContainText(
          deck.slides[3].title,
        );
        for (const index of [2, 5])
          await expect(phones[0].getByRole("dialog")).not.toContainText(
            deck.slides[index].title,
          );
      }
      for (const p of phones) {
        p.on("pageerror", (e) => errors.push(e.message));
        await p.goto(first);
        await expect(p).toHaveURL(first);
        await expect(p.getByRole("radio")).toHaveCount(0);
        await button(p, "Войти как студент").click();
        await expect(p.locator(".room-demo-profile")).toBeVisible();
      }
      await vote(1, [1, 0]);
      await button(host, "Закрыть").click();
      await slide(4);
      const readings = host.locator(".workshop-readings strong").last();
      await button(host, "Убрать средний фильтр").click();
      await expect(readings).toHaveText("0 I₀");
      await button(host, "Вставить средний фильтр").click();
      await expect(readings).toHaveText("0,125 I₀");
      await slide(5);
      await expect(host.locator(".slide-paper .formula .katex")).toBeVisible();
      await slide(6);
      await host.getByRole("button", { name: /^Комната / }).click();
      await expect(host.getByLabel("Следующее задание")).toHaveValue("compare");
      await button(host, "Начать следующий вопрос").click();
      await expect(host.locator(".room-state")).toContainText("Задание 2");
      await reloadTest(host);
      expect(await scan(host)).toBe(first);
      await expect(host.locator(".room-state")).toContainText("Задание 2");
      await vote(2, [1, 2]);
      const [download] = await Promise.all([
        host.waitForEvent("download"),
        button(host, "Скачать результаты").click(),
      ]);
      const csv = (await readFile(await download.path(), "utf8"))
        .trim()
        .split("\r\n");
      expect(csv).toHaveLength(5);
      expect(csv[0]).toContain("Номер ИСУ");
      expect(csv[1]).toMatch(/"900001";.*"B";.*"Верно";"Демо"$/);
      expect(csv[2]).toMatch(/"900002";.*"A";.*"Неверно";"Демо"$/);
      expect(csv[3]).toMatch(/"900001";.*"B";.*"Неверно";"Демо"$/);
      expect(csv[4]).toMatch(/"900002";.*"C";.*"Верно";"Демо"$/);
      await button(host, "Закрыть").click();
      await slide(7);
      for (const a of ["30", "60"]) {
        await button(host, a + "°").click();
        await expect(
          host.getByRole("slider", { name: "Средний угол α" }),
        ).toHaveValue(a);
        await expect(readings).toHaveText("0,094 I₀");
      }
      await slide(8);
      const scene = host.locator(".embedded-quantum");
      await expect(scene.locator(".stage canvas")).toBeVisible();
      await scene.getByRole("slider", { name: "Ширина щелей" }).fill("0.5");
      await expect(scene.locator(".slit-control-row output")).toHaveText(
        "0.50",
      );
      await expect(scene.locator(".time-readout")).not.toHaveText("t = 0.000");
      await slide(9);
      await expect(host.locator(".slide-paper")).toContainText("CSV");
      await slide(10);
      await expect(button(host, "Далее")).toBeDisabled();
      await expect(host.locator(".slide-paper")).toContainText(
        "github.com/Sanderr30/Wave2D",
      );
      expect(errors).toEqual([]);
    } finally {
      await Promise.all(phones.map((p) => p.close()));
    }
  });
}

test("the presenter has one keyboard-controlled seat in an open demonstration round", async ({
  page: host,
  browser,
}) => {
  await host.goto("./#author");
  await button(host, "Войти как администратор").click();
  await button(host, "Аккаунт").click();
  await host.getByRole("switch", { name: "Демо для аудитории" }).check();
  await host.keyboard.press("Escape");
  await button(host, "Материалы").click();
  await host.locator('.studio-dialog input[type="file"]').setInputFiles(file);
  await host.locator(".slide-mini").nth(2).click();
  await button(host, "Показ").click();
  await button(host, "Показать QR").click();
  const address = await scan(host);
  const counts = host.locator(".vote-count");
  const answers: number[] = [];
  host.on("request", r => {
    if (r.url().endsWith("/answer")) answers.push(r.postDataJSON().choice);
  });
  const phone = await browser.newPage();
  try {
    await phone.goto(address);
    await button(phone, "Войти как студент").click();
    await phone.getByRole("radio").first().check();
    await button(phone, "Отправить ответ").click();
    await expect(counts).toHaveText(["1", "0", "0", "0"]);
    await host.keyboard.press("6");
    await host.keyboard.press("2");
    await expect(counts).toHaveText(["1", "1", "0", "0"]);
    await host.reload();
    await expect(counts).toHaveText(["1", "1", "0", "0"]);
    await host.keyboard.press("3");
    await expect(counts).toHaveText(["1", "0", "1", "0"]);
    await expect(host.getByText("Участников: 2 · Ответов: 2")).toBeVisible();
    await button(host, reveal).click();
    await expect(button(host, "Скачать результаты")).toBeVisible();
    await host.keyboard.press("1");
    const [download] = await Promise.all([
      host.waitForEvent("download"),
      button(host, "Скачать результаты").click(),
    ]);
    const csv = (await readFile(await download.path(), "utf8")).trim().split("\r\n");
    expect(csv).toHaveLength(3);
    expect(csv[1]).toMatch(/"900001";.*"A";.*"Демо"$/);
    expect(csv[2]).toMatch(/"900002";.*"C";.*"Демо"$/);
    expect(answers).toEqual([1, 2]);
  } finally {
    await phone.close();
  }
});
