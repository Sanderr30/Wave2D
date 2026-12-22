import { localRole } from "../tests/localRole";
test.beforeEach(async ({ page }) => localRole(page, "admin"));
import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { defaults, experiments } from "../src/platform/models";

const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const title = (page: Page) =>
  page.getByLabel("Название лекции", { exact: true });
const status = (page: Page) => page.locator(".studio-state");
const unique = () => "Колебания " + randomUUID().slice(0, 8);

async function create(page: Page, name: string) {
  await page.goto("./#author");
  await btn(page, "Материалы").click();
  await btn(page, "Новая лекция").click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Название лекции").fill(name);
  await form.getByRole("button", { name: "Создать" }).click();
  await expect(title(page)).toHaveValue(name);
}
async function saved(page: Page, name: string) {
  await create(page, name);
  await btn(page, "Сохранить").click();

  await expect(status(page)).toHaveAttribute("data-revision", "1");
}
async function readRemote(page: Page, name: string) {
  await page.goto("./#author");
  await btn(page, "Материалы").click();

  const remote = page.locator(".studio-lists section").last();
  await remote.locator(".studio-item").filter({ hasText: name }).click();
  await expect(title(page)).toHaveValue(name);
}
test("the complete physics library is editable and usable from a published JSON deck", async ({
  page: host,
  browser,
}) => {
  test.setTimeout(120_000);
  const name = unique();
  const slides = experiments.map((e) => ({
    id: e.id,
    title: e.title,
    kind: "experiment",
    experiment: e.id,
    parameters: defaults(e),
  }));
  await host.goto("./#author");
  await btn(host, "Материалы").click();
  await host.locator('.studio-dialog input[type="file"]').setInputFiles({
    name: "experiments.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ version: 1, deck: { title: name, slides } }),
    ),
  });
  await expect(host.locator(".slide-mini")).toHaveCount(experiments.length);
  await btn(host, "Опубликовать").click();
  await host
    .getByRole("dialog")
    .getByRole("button", { name: /^Опубликовать/ })
    .click();

  const link = host.getByRole("dialog").locator('a[href*="#deck/"]');
  await expect(link).toBeVisible();
  const reader = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  const errors: string[] = [];
  reader.on("pageerror", (e) => errors.push(e.message));
  try {
    await reader.goto((await link.getAttribute("href"))!);
    for (const [i, model] of experiments.entries()) {
      await test.step(model.title, async () => {
        const graph = reader.locator(".plot-wrap svg");
        await expect(reader.getByRole("heading", { level: 1 })).toHaveText(
          model.title,
        );
        await expect(graph).toBeVisible();
        await expect(
          btn(reader, model.xLabel === "Время" ? "Пуск" : "Двигать маркер"),
        ).toBeInViewport();
        await expect(reader.locator(".slide-knobs input")).toHaveCount(
          model.controls.length,
        );
        const first = model.controls[0];
        const time = model.controls.find((c) => c.key === "time");
        if (time) {
          const slider = reader.getByRole("slider", { name: time.label });
          const ticks = graph.locator('text[text-anchor="end"]');
          const labels = await ticks.allTextContents();
          expect(labels).toHaveLength(5);
          const curve = graph.locator('path[fill="none"]');
          const height = () =>
            curve.evaluate((el) => (el as SVGPathElement).getBBox().height);
          const startHeight = await height();
          const marker = reader.getByRole("slider", { name: "Маркер графика" });
          await expect(btn(reader, "Изменять время")).toBeInViewport();
          await btn(reader, "Изменять время").click();
          await expect(slider).not.toHaveValue(String(time.initial));
          await btn(reader, "Остановить эволюцию").click();
          await expect(marker).toHaveValue("0");
          const paused = await slider.inputValue();
          await btn(reader, "Двигать маркер").click();
          await expect(marker).not.toHaveValue("0");
          await btn(reader, "Остановить маркер").click();
          await expect(slider).toHaveValue(paused);
          if (model.id === "standing") {
            // L = 2 m, v = 2 m/s, n = 1. At t = T/4 the string is flat.
            await slider.fill("0.5");
            await expect.poll(height).toBeLessThan(0.01);
          } else if (model.id === "gaussian") {
            // A free packet must not jump back to its starting width.
            await slider.fill("4.9");
            await btn(reader, "Изменять время").click();
            await expect(slider).toHaveValue("5");
            await expect(btn(reader, "Изменять время")).toBeVisible();
            await expect.poll(height).toBeLessThan(startHeight / 3);
          } else if (model.id === "coherent-oscillator") {
            await slider.fill("0.999");
            await btn(reader, "Изменять время").click();
            await expect
              .poll(async () => Number(await slider.inputValue()))
              .toBeLessThan(0.5);
            await btn(reader, "Остановить эволюцию").click();
          }
          await expect(ticks).toHaveText(labels);
          await btn(reader, "Сбросить параметры").click();
          await expect(slider).toHaveValue(String(time.initial));
          await expect(marker).toHaveValue("0");
        }
        if (first) {
          const slider = reader.locator(".slide-knobs input").first();
          await slider.fill(
            String(first.initial === first.max ? first.min : first.max),
          );
          await expect(slider).not.toHaveValue(String(first.initial));
        }
        await reader
          .getByRole("slider", { name: "Маркер графика" })
          .fill("0.5");
        expect(
          await graph.evaluate((el) =>
            /NaN|Infinity|undefined/.test(el.outerHTML),
          ),
        ).toBeFalsy();
        await expect(reader.locator(".slide-model")).not.toContainText(
          /NaN|Infinity|undefined/,
        );
        await btn(reader, "Сбросить параметры").click();
        if (first)
          await expect(
            reader.locator(".slide-knobs input").first(),
          ).toHaveValue(String(first.initial));
        if (i < experiments.length - 1) await btn(reader, "Далее").click();
      });
    }
    await expect(btn(reader, "Далее")).toBeDisabled();
    expect(errors).toEqual([]);
  } finally {
    await reader.close();
    await btn(host, "Скрыть от студентов").click();
    await expect(status(host)).toHaveAttribute("data-revision", "2");
  }
});
test("a delayed write, a lost reply and offline edits all preserve the last keystroke", async ({
  page,
  context,
}) => {
  const name = unique();
  await saved(page, name);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let arrived!: () => void;
  const stored = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  await page.route(
    "**/api/slides/editor/*",
    async (route) => {
      const response = await route.fetch();
      arrived();
      await held;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await title(page).fill(name + " A");
  await btn(page, "Сохранить").click();
  await stored;
  await expect(status(page)).toContainText("Сохранение");
  await title(page).fill(name + " Б");
  release();
  await expect(status(page)).toHaveAttribute("data-revision", "3");
  await expect(title(page)).toHaveValue(name + " Б");
  await page.route(
    "**/api/slides/editor/*",
    async (route) => {
      await route.fetch();
      await route.abort("internetdisconnected");
    },
    { times: 1 },
  );
  await title(page).fill(name + " В");
  await btn(page, "Сохранить").click();
  await expect(status(page)).toHaveAttribute("data-revision", "4");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await context.setOffline(true);
  await title(page).fill(name + " Г");
  await btn(page, "Сохранить").click();
  await expect(page.getByRole("alert")).toContainText("Нет связи");
  await title(page).fill(name + " Д");
  await context.setOffline(false);
  await expect(status(page)).toHaveAttribute("data-revision", "5");
  await page.reload();
  await expect(title(page)).toHaveValue(name + " Д");
  await btn(page, "Версии").click();
  const versions = page.getByRole("dialog").locator(".studio-item");
  await expect(versions).toHaveCount(4);
  await expect(versions.filter({ hasText: "Автосохранение" })).toHaveCount(1);
  await expect(versions.filter({ hasText: name + " Б" })).toHaveCount(0);
  await expect(versions.nth(1)).toContainText(name + " В");
  page.once("dialog", (dialog) => dialog.accept());
  await versions.last().click();
  await expect(title(page)).toHaveValue(name + " Д");
  await btn(page, "Восстановить").click();
  await expect(title(page)).toHaveValue(name);
  await expect(status(page)).toHaveAttribute("data-revision", "7");
  await btn(page, "Отменить").click();
  await expect(title(page)).toHaveValue(name + " Д");
  await expect(status(page)).toHaveAttribute("data-revision", "8");
});
test("a slow save offers the latest JSON while pending and a failed access check keeps that draft private until retry", async ({
  page,
}) => {
  const name = unique();
  await saved(page, name);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    "**/api/slides/editor/*",
    async (route) => {
      await held;
      await route.fulfill({ status: 502 });
    },
    { times: 1 },
  );
  await title(page).fill(name + " A");
  await btn(page, "Сохранить").click();
  const notice = page
    .locator(".wave-toast")
    .filter({ hasText: "Сервер долго отвечает" });
  const last = name + " Б";
  try {
    await expect(notice).toBeInViewport();
    await title(page).fill(last);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      notice.getByRole("button", { name: "Скачать копию" }).click(),
    ]);
    expect(
      JSON.parse(await readFile(await download.path(), "utf8")).deck.title,
    ).toBe(last);
    await expect(status(page)).toContainText("Сохранение");
  } finally {
    release();
  }
  await expect(status(page)).toContainText("Нет подтверждения");
  await expect(notice).toHaveCount(0);
  await page.route(
    "**/api/slides/status",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 },
  );
  const requested: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/slides/editor")) requested.push(r.url());
  });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Не удалось проверить доступ" }),
  ).toBeVisible();
  await expect(title(page)).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(last);
  expect(requested).toEqual([]);
  await btn(page, "Повторить").click();
  await expect(title(page)).toHaveValue(last);
  await expect(status(page)).toHaveAttribute("data-revision", "2");
  await btn(page, "Версии").click();
  const snapshots = page.getByRole("dialog").locator(".studio-item");
  await expect(snapshots).toHaveCount(2);
  await expect(snapshots.first()).toContainText(last);
});
test("a reload before receipt reconciles the exact revision without creating another publication", async ({
  page,
}) => {
  const name = unique();
  await saved(page, name);
  await title(page).fill(name + " 2");
  let resolve!: () => void;
  const wrote = new Promise<void>((done) => (resolve = done));
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  await page.route(
    "**/api/slides/editor/*",
    async (route) => {
      await route.fetch();
      resolve();
      await held;
      await route.abort("internetdisconnected");
    },
    { times: 1 },
  );
  await page.route(
    "**/api/slides/editor/*/2",
    (route) => route.abort("internetdisconnected"),
    { times: 1 },
  );
  await btn(page, "Опубликовать").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Опубликовать/ })
    .click();
  await wrote;
  try {
    const modal = page.getByRole("dialog");
    await expect(modal.getByText("Публикуем…", { exact: true })).toBeVisible();
    await expect(
      modal.getByRole("button", { name: "Закрыть", exact: true }),
    ).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(modal).toBeVisible();
    await expect(
      modal.getByRole("button", { name: "Скачать копию" }),
    ).toBeInViewport();
  } finally {
    release();
  }
  await expect(page.getByRole("alert")).toContainText("Нет связи");
  await page.reload();
  await expect(status(page)).toHaveAttribute("data-revision", "2");
  await btn(page, "Публикация").click();
  await expect(page.getByText("Доступно студентам")).toBeVisible();
  const link = page.getByRole("dialog").locator('a[href*="#deck/"]');
  await expect(link).toHaveAttribute("href", /#deck\/[a-z0-9-]+$/);
  await btn(page, "Скрыть от студентов").click();
  await expect(status(page)).toHaveAttribute("data-revision", "3");
  await btn(page, "Версии").click();
  const versions = page.getByRole("dialog").locator(".studio-item");
  await expect(versions).toHaveCount(3);
  await expect(versions.filter({ hasText: "опубликована" })).toHaveCount(0);
});
test("search, reopen and cancel a slow download without duplicating or replacing the current draft", async ({
  page,
}) => {
  const name = unique();
  await saved(page, name);
  await btn(page, "Слайд").click();
  await btn(page, "Текст и формула").click();
  await page
    .getByLabel("Заголовок слайда", { exact: true })
    .fill("Второй слайд");
  await btn(page, "Сохранить").click();
  await expect(status(page)).toHaveAttribute("data-revision", "2");
  const modal = page.getByRole("dialog");
  const search = modal.getByRole("searchbox", { name: "Поиск материалов" });
  const local = modal
    .locator(".studio-lists section")
    .first()
    .locator(".studio-item");
  const remote = modal
    .locator(".studio-lists section")
    .last()
    .locator(".studio-item");
  for (let i = 0; i < 2; i++) {
    await btn(page, "Материалы").click();
    await search.fill("нет такой лекции " + name);
    await expect(modal.getByText("Ничего не найдено")).toHaveCount(2);
    await search.fill(name.toUpperCase());
    await expect(local).toHaveCount(1);
    await expect(remote).toHaveCount(1);
    await expect(btn(page, "Новая лекция")).toBeInViewport();
    await remote.click();
    await expect(modal).toHaveCount(0);
    await expect(
      page.getByLabel("Заголовок слайда", { exact: true }),
    ).toHaveValue("Второй слайд");
  }
  let release!: () => void;
  const hold = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    "**/api/slides/editor/*",
    async (route) => {
      const response = await route.fetch();
      await hold;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await btn(page, "Материалы").click();
  await search.fill(name);
  const read = page.waitForRequest("**/api/slides/editor/*");
  await remote.click();
  await read;
  await btn(page, "Закрыть").click();
  await title(page).fill(name + " Новый");
  const finished = page.waitForResponse("**/api/slides/editor/*");
  release();
  await finished;
  await expect(status(page)).toHaveAttribute("data-revision", "3");
  await page.reload();
  await expect(title(page)).toHaveValue(name + " Новый");
});
test("restoring an old version first preserves unsynced text and blocks the restore on a failed save", async ({
  page,
}) => {
  const name = unique();
  await saved(page, name);
  const changed = name + " Правки";
  const fail = async () => {
    await page.route("**/api/slides/editor/*", async (route) => {
      if (route.request().method() === "PUT")
        await route.abort("internetdisconnected");
      else await route.continue();
    });
  };
  await fail();
  await title(page).fill(changed);
  await btn(page, "Сохранить").click();
  await expect(page.getByRole("alert")).toContainText("Нет связи");
  const restore = async () => {
    await btn(page, "Версии").click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("dialog").locator(".studio-item").last().click();
    await btn(page, "Восстановить").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await restore();
  await expect(title(page)).toHaveValue(changed);
  await expect(page.getByRole("alert")).toContainText("Нет связи");
  await page.unroute("**/api/slides/editor/*");
  await restore();
  await expect(title(page)).toHaveValue(name);
  await expect(status(page)).toHaveAttribute("data-revision", "3");
  await btn(page, "Версии").click();
  const entries = page.getByRole("dialog").locator(".studio-item");
  await expect(entries).toHaveCount(3);
  await expect(entries.nth(1)).toContainText(changed);
});
test("a second lecturer cannot overwrite another revision, both variants survive", async ({
  page: first,
  browser,
  baseURL,
}) => {
  const name = unique();
  await saved(first, name);
  const second = await browser.newPage({ baseURL });
  try {
    await localRole(second);
    await readRemote(second, name);
    await title(first).fill(name + " Первая");
    await btn(first, "Сохранить").click();
    await expect(status(first)).toHaveAttribute("data-revision", "2");
    await title(second).fill(name + " Вторая");
    await btn(second, "Сохранить").click();
    await expect(status(second)).toContainText("Конфликт");
    await expect(btn(second, "Опубликовать")).toBeDisabled();
    await btn(second, "Сохранить копию").click();
    await expect(status(second)).toHaveAttribute("data-revision", "1");
    await second.reload();
    await expect(title(second)).toHaveValue(name + " Вторая · копия");
    await btn(second, "Материалы").click();
    const remote = second.locator(".studio-lists section").last();
    await expect(
      remote.locator(".studio-item").filter({ hasText: name }),
    ).toHaveCount(2);
    await remote
      .locator(".studio-item")
      .filter({ hasText: name + " Первая" })
      .click();
    await expect(title(second)).toHaveValue(name + " Первая");
    await expect(status(second)).toHaveAttribute("data-revision", "2");
  } finally {
    await second.close();
  }
});
test("ticketed voting on an authored slide, reveal and student privacy before and after the vote", async ({
  page: host,
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(90_000);
  await host.setViewportSize({ width: 1024, height: 640 });
  const name = unique();
  await create(host, name);
  await btn(host, "Вопрос с QR").click();
  await host
    .getByLabel("Текст вопроса", { exact: true })
    .fill("Во сколько раз возрастёт период?");
  await host
    .getByLabel("Текст слайда", { exact: true })
    .fill(
      "Увеличим массу в четыре раза при постоянной жёсткости и без трения.",
    );
  await btn(host, "Формула").click();
  await host
    .getByLabel("Формула", { exact: true })
    .fill(String.raw`T=2\pi\sqrt{m/k}`);
  await host.getByLabel("Вариант 1").fill("В четыре");
  await host.getByLabel("Вариант 2").fill("В два");
  await host.getByLabel("Верный ответ 2").check();
  const feedback = "Период пропорционален корню из массы.";
  await host.getByLabel("Разбор ответа").fill(feedback);
  await btn(host, "Опубликовать").click();
  await host
    .getByRole("dialog")
    .getByRole("button", { name: /^Опубликовать/ })
    .click();

  const link = host.getByRole("dialog").locator('a[href*="#deck/"]');
  await expect(link).toBeVisible();
  const url = (await link.getAttribute("href"))!;
  const id = url.split("#deck/")[1];
  expect(url).toBe(baseURL + "#deck/" + id);
  const snapshot = await (
    await request.get("./api/slides/public/" + id)
  ).json();
  expect(snapshot.deck.slides).toHaveLength(1);
  expect(snapshot.deck.slides[0].text).toContain("Увеличим массу");
  expect(JSON.stringify(snapshot)).not.toContain(
    "Во сколько раз возрастёт период?",
  );
  expect(JSON.stringify(snapshot)).not.toContain(feedback);
  expect(snapshot).not.toHaveProperty("mutation");
  expect(snapshot).not.toHaveProperty("digest");
  await btn(host, "Закрыть").click();
  await btn(host, "Показ").click();
  await expect(host.getByText(feedback)).toHaveCount(0);
  await btn(host, "Вход по личным кодам").click();
  await expect(
    host.getByRole("dialog", { name: "Вход по личным кодам" }),
  ).toBeVisible();
  await host.getByLabel("Сколько кодов выдать").fill("2");
  await btn(host, "Открыть голосование").click();
  const invitation = host.getByRole("link", { name: "Ссылка для участников" });
  await expect(invitation).toBeVisible();
  const room = (await invitation.getAttribute("href"))!;
  expect(room).toMatch(/#classroom\/[A-F0-9]{6}\/lecture$/);
  const [download] = await Promise.all([
    host.waitForEvent("download"),
    btn(host, "Скачать личные коды").click(),
  ]);
  const codes = (await readFile(await download.path(), "utf8"))
    .trim()
    .split(/\r?\n/);
  expect(codes.length).toBe(2);
  expect(new Set(codes).size).toBe(2);
  await expect(
    btn(host, "Закрыть голосование и показать ответ"),
  ).toBeInViewport();
  const student = await browser.newPage({
    viewport: { width: 320, height: 650 },
  });
  const peer = await browser.newPage({ viewport: { width: 390, height: 780 } });
  const reader = await browser.newPage();
  try {
    await peer.route("**/wave2d-config.js", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: 'window.WAVE2D_CONFIG={classroomApiBase:"./separate-workshop-backend"};',
      }),
    );
    await reader.goto(baseURL + "#practice");
    await expect(
      reader.getByRole("heading", { name: "Тесты", exact: true }),
    ).toBeVisible();
    await expect(
      reader.locator(".course-materials a").filter({ hasText: name }),
    ).toHaveCount(0);
    await reader.goto(url);
    await expect(reader.locator(".slide-counter")).toHaveText(/^1 \/ 1/);
    await expect(btn(reader, "Далее")).toBeDisabled();
    await expect(btn(reader, "Показать QR")).toHaveCount(0);
    await expect(reader.getByText(/Увеличим массу/)).toBeVisible();
    await expect(reader.getByText(feedback)).toHaveCount(0);
    for (const p of [student, peer]) {
      await p.goto(room);
      await expect(p.getByLabel("Личный код")).toBeVisible();
      await expect(p.locator(".room-prompt")).toHaveText(
        "Войдите в комнату, чтобы увидеть вопрос",
      );
      await expect(p.getByRole("radio")).toHaveCount(0);
      await expect(
        p.locator(".vote-count,.quiz-explanation,.teacher-controls"),
      ).toHaveCount(0);
    }
    const joins: string[] = [];
    await student.route("**/api/classroom/rooms/*/join", async (route) => {
      joins.push(route.request().postData()!);
      // The first valid attempt never reaches Go. The second consumes the
      // ticket but loses its response. The final attempt must reclaim it.
      if (joins.length === 2) await route.abort("connectionreset");
      else if (joins.length === 3) {
        const accepted = await route.fetch();
        expect(accepted.status()).toBe(201);
        await route.abort("internetdisconnected");
      } else await route.continue();
    });
    await student.getByLabel("Личный код").fill("0");
    await btn(student, "Участвовать").click();
    await expect(student.getByRole("alert")).toContainText("Код неверный");
    expect(joins).toHaveLength(1);
    await student.getByLabel("Личный код").fill(codes[0].toLowerCase());
    await btn(student, "Участвовать").click();
    await expect(btn(student, "Отправить ответ")).toBeDisabled();
    expect(joins).toHaveLength(4);
    expect(new Set(joins.slice(1)).size).toBe(1);
    await peer.getByLabel("Личный код").fill(codes[0]);
    await btn(peer, "Участвовать").click();
    await expect(peer.getByRole("alert")).toContainText("уже использован");
    // All attempts fail before reaching the server. Keep the ticket
    // available for a manual retry, using the same identity throughout.
    const identities: string[] = [];
    await peer.route("**/api/classroom/rooms/*/join", async (route) => {
      const { clientId } = route.request().postDataJSON();
      identities.push(clientId);
      if (identities.length <= 3) await route.abort("connectionreset");
      else await route.continue();
    });
    await peer.getByLabel("Личный код").fill(codes[1]);
    await btn(peer, "Участвовать").click();
    await expect(peer.getByRole("alert")).toContainText("Не удалось связаться");
    await expect(peer.getByLabel("Личный код")).toHaveValue(codes[1]);
    expect(identities).toHaveLength(3);
    await expect(host.getByText("Участников: 1 · Ответов: 0")).toBeVisible();
    await btn(peer, "Участвовать").click();
    await expect(btn(peer, "Отправить ответ")).toBeDisabled();
    expect(identities).toHaveLength(4);
    expect(identities[0]).toBeTruthy();
    expect(new Set(identities).size).toBe(1);
    await expect(host.getByText("Участников: 2 · Ответов: 0")).toBeVisible();
    for (const p of [student, peer]) {
      await expect(p.locator(".room-prompt .katex")).toBeVisible();
      await expect(p.getByRole("radio")).toHaveCount(2);
      await expect(p.getByRole("radio").first()).toBeEnabled();
    }
    await student.getByLabel("В четыре").check();
    await btn(student, "Отправить ответ").click();
    await expect(student.getByText("Ответ принят.")).toBeInViewport();
    await student.reload();
    await expect(student.getByLabel("В четыре")).toBeChecked();
    await student.getByLabel("В два").check();
    await expect(student.getByText(/Сейчас учтён вариант/)).toBeInViewport();
    await peer.getByLabel("В два").check();
    // Unlike joining, a vote must never be resubmitted without a click.
    let attempts = 0;
    await peer.route("**/api/classroom/rooms/*/answer", async (route) => {
      if (++attempts === 1) await route.abort("connectionreset");
      else await route.continue();
    });
    await btn(peer, "Отправить ответ").click();
    await expect(peer.getByRole("alert")).toContainText("Не удалось связаться");
    await expect(peer.getByLabel("В два")).toBeChecked();
    await expect(peer.getByText("Ответ принят.")).toHaveCount(0);
    await expect(host.locator(".vote-count")).toHaveText(["1", "0"]);
    expect(attempts).toBe(1);
    await btn(peer, "Отправить ответ").click();
    await expect(peer.getByText("Ответ принят.")).toBeVisible();
    await expect(peer.getByRole("alert")).toHaveCount(0);
    expect(attempts).toBe(2);
    await expect(host.locator(".vote-count")).toHaveText(["1", "1"]);
    await expect(student.locator(".vote-count")).toHaveCount(0);
    await btn(host, "Закрыть").click();
    await expect(btn(host, "Проверить ответ")).toHaveCount(0);
    await host.reload();
    await expect(
      host.getByRole("dialog", { name: "Голосование" }),
    ).toBeVisible();
    await expect(host.locator(".editable,.answer-key")).toHaveCount(0);
    await expect(host.getByText(feedback)).toHaveCount(0);
    await expect(host.locator(".vote-count")).toHaveText(["1", "1"]);
    await btn(host, "Закрыть голосование и показать ответ").click();
    await expect(
      student.getByText(/Неверно. Ваш ответ: В четыре/),
    ).toBeVisible();
    await expect(peer.getByText(/Верно. Ваш ответ: В два/)).toBeVisible();
    await expect(student.getByLabel("В четыре")).toBeChecked();
    await expect(student.getByLabel("В два")).toBeDisabled();
    await reader.reload();
    await expect(reader.locator(".slide-counter")).toHaveText(/^1 \/ 1/);
    await expect(reader.getByText(feedback)).toHaveCount(0);
    await expect(reader.getByRole("radio")).toHaveCount(0);
    await btn(host, "Повторить задание").click();
    await expect(student.locator(".room-heading")).toContainText("Задание 2");
    await expect(student.locator("input:checked")).toHaveCount(0);
    await expect(host.getByText("Участников: 2 · Ответов: 0")).toBeVisible();
    await btn(host, "Закрыть голосование и показать ответ").click();
    await btn(host, "Закрыть").click();
    await btn(host, "В редактор").click();
    await btn(host, "Публикация").click();
    await btn(host, "Скрыть от студентов").click();
    await expect(status(host)).toHaveAttribute("data-revision", "2");
    await reader.reload();
    await expect(reader.getByRole("status")).toContainText("не опубликована");
  } finally {
    await Promise.all([student.close(), peer.close(), reader.close()]);
  }
});

test("an open QR room uses the inline prompt and tallies a vote", async ({ page, browser }) => {
  await create(page, unique());
  await page.getByLabel("Текст слайда", { exact: true }).fill("Сравним колебания двух грузов.");
  await btn(page, "Вопрос с QR").click();
  await page.getByLabel("Текст вопроса", { exact: true }).fill("Во сколько раз изменится период?");
  await page.getByLabel("Вариант 1", { exact: true }).fill("В два");
  await page.getByLabel("Вариант 2", { exact: true }).fill("В четыре");
  await page.getByRole("radio", { name: "Верный ответ 1" }).check();

  await btn(page, "Показ").click();
  await btn(page, "Показать QR").click();
  const invite = page.getByRole("link", { name: "Ссылка для участников" });
  await expect(invite).toBeVisible();
  // Regular QR rooms must ignore presentation shortcuts.
  await page.keyboard.press("2");
  const phone = await browser.newPage({ viewport: { width: 375, height: 740 } });
  try {
    await phone.goto((await invite.getAttribute("href"))!);
    await btn(phone, "Участвовать").click();
    await expect(phone.locator(".room-prompt > p")).toHaveText("Во сколько раз изменится период?");
    await expect(phone.getByText("Сравним колебания двух грузов.")).toBeVisible();
    await phone.getByRole("radio", { name: "В два", exact: true }).check();
    await btn(phone, "Отправить ответ").click();
    await expect(page.getByText("Участников: 1 · Ответов: 1")).toBeVisible();
  } finally {
    await phone.close();
  }
});

test("a slide with two authored experiments keeps both after publication", async ({ page, browser }) => {
  await create(page, unique());
  for (const title of ["Гармонический осциллятор · пружина", "Щель и дифракционная решётка"]) {
    await btn(page, "Опыт").click();
    await page.getByRole("dialog").locator(".model-card")
      .filter({ has: page.getByText(title, { exact: true }) }).click();
  }
  await page.getByRole("slider", { name: "Масса", exact: true }).fill("4");
  await btn(page, "Опубликовать").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Опубликовать", exact: true }).click();
  const link = dialog.locator('a[href*="#deck/"]');
  await expect(link).toBeVisible();
  const reader = await browser.newPage();
  try {
    await reader.goto((await link.getAttribute("href"))!);
    await expect(reader.getByRole("slider", { name: "Масса", exact: true })).toHaveValue("4");
    await expect(reader.getByRole("group", { name: "Щель и дифракционная решётка" })).toBeVisible();
    await expect(reader.locator(".slide-counter")).toHaveText("1 / 1");
  } finally {
    await reader.close();
  }
});

test("published local checks work for both the presenter and a student without a room", async ({
  page: host,
  browser,
}) => {
  await create(host, unique());
  await btn(host, "Вопрос без QR").click();
  await host.getByLabel("Текст вопроса", { exact: true }).fill("Какая единица частоты?");
  await host.getByLabel("Вариант 1").fill("Герц");
  await host.getByLabel("Вариант 2").fill("Метр");
  await host.getByRole("radio", { name: "Верный ответ 1" }).check();
  await host.getByLabel("Разбор ответа").fill("Один герц означает одно колебание в секунду.");
  await btn(host, "Опубликовать").click();
  await host.getByRole("dialog").getByRole("button", { name: "Опубликовать" }).click();
  const url = await host.locator("dialog a.publication-url").getAttribute("href");
  const student = await browser.newPage({ viewport: { width: 375, height: 812 } });
  try {
    await student.goto(url!);
    await btn(host, "Открыть показ").click();
    for (const p of [student, host]) {
      await expect(btn(p, "Проверить ответ")).toBeDisabled();
      await expect(btn(p, "Показать QR")).toHaveCount(0);
      await expect(p.locator(".slide-result")).toHaveCount(0);
      await p.context().setOffline(true);
      await p.getByRole("radio").first().check();
      await btn(p, "Проверить ответ").click();
      await expect(p.locator(".slide-result")).toContainText("Верно.");
      await expect(p.locator(".slide-result")).toContainText("одно колебание");
      await btn(p, "Ещё раз").click();
      await expect(p.locator(".slide-result")).toHaveCount(0);
    }
  } finally {
    await student.close();
  }
});

test("the quantum sandbox can be added and used in a public lecture", async ({ page, browser }) => {
  await create(page, unique());
  await btn(page, "Опыт").click();
  const gallery = page.getByRole("dialog");
  await gallery.getByRole("searchbox", { name: "Поиск опыта" }).fill("Волновой пакет в потенциале");
  await gallery.locator(".model-card").filter({ hasText: "Волновой пакет в потенциале" }).click();
  await expect(btn(page, "Запустить")).toBeEnabled();
  await btn(page, "Опубликовать").click();
  const publication = page.getByRole("dialog");
  await publication.getByRole("button", { name: "Опубликовать", exact: true }).click();
  const link = publication.locator('a[href*="#deck/"]');
  await expect(link).toBeVisible();
  const reader = await browser.newPage();
  try {
    await reader.goto((await link.getAttribute("href"))!);
    await expect(reader.getByRole("group", { name: "Волновой пакет в потенциале" })).toBeVisible();
    await expect(btn(reader, "Запустить")).toBeEnabled();
    await btn(reader, "Один шаг").click();
    await expect(reader.locator(".quantum-lab .model-chip")).not.toHaveText("t = 0");
    await btn(reader, "2D").click();
    await expect(reader.locator(".surface-canvas")).toBeVisible();
  } finally {
    await reader.close();
  }
});
