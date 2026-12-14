import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("author exports two lessons, reopens them and a student solves the published assignment", async ({
  page,
}) => {
  await page.goto("/#author");
  await page.getByRole("button", { name: "Добавить пример" }).click();
  await page.getByLabel("Адрес занятия").fill("spring");
  await page.getByRole("button", { name: "Как видит студент" }).click();
  await expect(
    page.locator(".teacher-lesson .markdown-with-math .katex").first(),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Пружинный осциллятор" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "К редактированию" }).click();
  await page.getByText("+ Новое занятие").click();
  await page.getByLabel("Название занятия").fill("Единицы энергии");
  await page.getByLabel("Адрес занятия").fill("energy");
  await page.getByText("+ Добавить вопрос").click();
  await page.getByLabel("Формулировка").fill("В чём измеряется энергия в СИ?");
  await page.getByLabel("Вариант 1").fill("Ватт");
  await page.getByLabel("Вариант 2").fill("Джоуль");
  await page.getByLabel("Разбор ответа").fill("Ватт измеряет мощность.");
  await page.getByText("Скачать сборник").click();
  await expect(page.getByRole("alert")).toContainText("выберите верный");
  await page.getByLabel("Верный ответ 2").check();
  await page.getByText("Сохранить в этой вкладке").click();
  await page.reload();
  await page.getByText("Открыть черновик").click();
  await expect(page.getByLabel("Адрес занятия")).toHaveValue("spring");
  const download = page.waitForEvent("download");
  await page.getByText("Скачать сборник").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("lessons.json");
  const body = await readFile(await file.path(), "utf8");
  await page.reload();
  await page
    .locator('.teacher-editor input[type="file"]')
    .setInputFiles(await file.path());
  await expect(page.getByText("2. Единицы энергии")).toBeVisible();
  await page.goto("/#program");
  await expect(page.getByText("Единицы энергии")).toHaveCount(0);
  await page.route("**/teacher/lessons.json", (route) =>
    route.fulfill({ contentType: "application/json", body }),
  );
  await page.reload();
  await page.getByRole("link", { name: /Единицы энергии/ }).click();
  await expect(page).toHaveURL(/#teacher\/energy$/);
  await page.getByLabel("Джоуль").check();
  await page.getByRole("button", { name: "Проверить ответы" }).click();
  await expect(page.getByText("Верно 1 из 1")).toBeVisible();
  await expect(page.getByText("Ватт измеряет мощность.")).toBeVisible();
  await page.goto("/#practice");
  await expect(page.locator('a[href="#teacher/energy"]')).toBeVisible();
});

test("bad teacher file leaves built-in lessons available", async ({ page }) => {
  await page.route("**/teacher/lessons.json", (route) =>
    route.fulfill({ body: "bad" }),
  );
  await page.goto("/#program");
  await expect(page.getByRole("alert")).toContainText("синтаксис");
  await expect(page.locator(".roadmap-lesson")).toHaveCount(16);
});
