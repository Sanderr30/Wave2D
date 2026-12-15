import { reloadTest } from "../tests/reloadTest";
import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { gif } from "../tests/imageFixtures";
const btn = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const step = (page: Page, id: number) =>
  expect(page.locator(".slide-counter")).toHaveText(
    new RegExp("^" + (id + 1) + " /"),
  );

for (const mode of ["each", "end"])
  test(
    "self-check with skipped pages, reload, review and retry in " +
      mode +
      " mode",
    async ({ page, request }) => {
      const headers = { "X-Wave2D-Demo": "admin" };
      const template = await request.get(
        "./api/slides/practice/polarizers/template",
        { headers },
      );
      expect(template.ok()).toBe(true);
      const id = randomUUID();
      const deck = await template.json();
      const upload = await request.post("./api/slides/media/upload", {
        headers: { ...headers, "Content-Type": "application/octet-stream" },
        data: gif,
      });
      expect(upload.ok()).toBe(true);
      const imageID = (await upload.json()).id;
      expect(imageID).toMatch(/^[a-f0-9]{64}$/);
      const alt = "Оси поляризаторов";
      deck.slides[2].extras = [
        { id: "axes", kind: "image", value: imageID, alt },
      ];
      const illustration = page.getByRole("img", { name: alt, exact: true });
      const fetches: string[] = [];
      page.on("request", (r) => {
        if (r.url().endsWith("/media/read")) fetches.push(r.url());
      });
      const result = await request.put("./api/slides/editor/" + id, {
        headers,
        data: {
          base: 0,
          mutation: randomUUID(),
          mode: "publish",
          deck: {
            ...deck,
            title: "Поляризаторы " + id.slice(0, 8),
            feedback: mode,
          },
        },
      });
      expect(result.ok()).toBe(true);
      await page.setViewportSize({ width: 375, height: 720 });
      await page.goto("./#deck/" + id);
      await expect(page.getByRole("radio")).toHaveCount(0);
      await expect(
        page.getByText(
          mode === "each"
            ? "Разбор после каждого вопроса"
            : "Разбор в конце теста",
        ),
      ).toBeVisible();
      expect(fetches).toHaveLength(0);
      const start = page.waitForResponse((r) => r.url().endsWith("/start"));
      await btn(page, "Начать тест").click();
      const { token } = await (await start).json();
      expect(token).toBeTruthy();
      const readImage = () =>
        request.post("./api/slides/media/read", {
          data: { deck: id, id: imageID, token },
        });
      const select = page.getByRole("combobox", {
        name: "Когда показывать разбор",
      });
      await expect(select).toHaveCount(0);
      await expect(page.getByRole("radio").first()).toBeVisible();
      await btn(page, "Выбрать слайд").click();
      const last = page.locator(".jump-grid button").nth(2);
      await expect(last.locator(".studio-thumb")).toBeVisible();
      await expect(last.locator(".jump-caption")).toContainText("3");
      await expect(last.locator(".jump-caption")).toBeVisible();
      expect(fetches).toHaveLength(0);
      expect((await readImage()).status()).toBe(404);
      await last.click();
      await expect(illustration).toBeVisible();
      await expect(illustration).toHaveJSProperty("naturalWidth", 24);
      expect(await (await readImage()).body()).toEqual(gif);
      await page.getByRole("radio", { name: "Ноль", exact: true }).check();
      if (mode === "each") await btn(page, "Проверить ответ").click();
      if (mode === "end") {
        await expect(btn(page, "Проверить ответы")).toHaveCount(0);
        await expect(btn(page, "Завершить тест")).toHaveCount(0);
        await btn(page, "Выбрать слайд").focus();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("End");
        await expect(page.locator(".test-results")).toHaveCount(0);
        await reloadTest(page);
        await step(page, 2);
        await expect(illustration).toBeVisible();
        await expect(page.locator(".test-results")).toHaveCount(0);
        await expect(
          page.getByRole("radio", { name: "Ноль", exact: true }),
        ).toBeChecked();
      }
      await btn(page, "К пропущенному вопросу").click();
      await step(page, 0);
      await page
        .getByRole("radio", { name: "Да, I / I₀ = 1/8", exact: true })
        .check();
      if (mode === "each") await btn(page, "Проверить ответ").click();
      await btn(page, "Далее").click();
      await reloadTest(page);
      await step(page, 1);
      await expect(select).toHaveCount(0);
      await page.getByRole("radio", { name: "I₀/2", exact: true }).check();
      if (mode === "each") {
        await btn(page, "Проверить ответ").click();
        await btn(page, "Итоги").click();
      } else {
        await btn(page, "К завершению").click();
        await expect(page.locator(".finish-test .review-row")).toHaveCount(3);
        await reloadTest(page);
        await expect(page.locator(".finish-test .review-row")).toHaveCount(3);
        await btn(page, "Проверить ответы").click();
      }
      await expect(page.locator(".review-row.right")).toHaveCount(3);
      await reloadTest(page);
      await expect(page.locator(".review-row.right")).toHaveCount(3);
      await page.locator(".review-row").last().click();
      await expect(illustration).toBeVisible();
      await step(page, 2);
      await expect(
        page.getByRole("radio", { name: "Ноль", exact: true }),
      ).toBeChecked();
      await btn(page, "Итоги").click();
      await btn(page, "Пройти ещё раз").click();
      await step(page, 0);
      await expect(page.locator("input:checked,.slide-result")).toHaveCount(0);
      await expect(illustration).toHaveCount(0);
    },
  );
