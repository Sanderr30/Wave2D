import { reloadTest } from "../tests/reloadTest";
import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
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
      const result = await request.put("./api/slides/editor/" + id, {
        headers,
        data: {
          base: 0,
          mutation: randomUUID(),
          mode: "publish",
          deck: {
            ...(await template.json()),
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
      await btn(page, "Начать тест").click();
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
      await last.click();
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
      await step(page, 2);
      await expect(
        page.getByRole("radio", { name: "Ноль", exact: true }),
      ).toBeChecked();
      await btn(page, "Итоги").click();
      await btn(page, "Пройти ещё раз").click();
      await step(page, 0);
      await expect(page.locator("input:checked,.slide-result")).toHaveCount(0);
    },
  );
