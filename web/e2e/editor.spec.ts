import { test, expect, type Page } from "@playwright/test";
import { gif, png } from "../tests/imageFixtures";
import { localRole } from "../tests/localRole";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const slide = (page: Page, index: number) => page.locator(".slide-mini").nth(index);
const slides = (page: Page) => page.locator(".slide-mini");
const paper = (page: Page) => page.locator(".slide-paper");
const clipboard = "ControlOrMeta";

async function create(page: Page, title = "Лабораторная работа") {
  await page.goto("/#author?new=lecture");
  await page.getByRole("dialog").getByLabel("Название лекции").fill(title);
  await button(page, "Создать").click();
  await expect(slides(page)).toHaveCount(1);
}

async function addSlide(page: Page, template = "Текст и формула") {
  await button(page, "Слайд").click();
  await page.getByRole("dialog").getByRole("button", { name: template, exact: true }).click();
}

async function addExperiment(page: Page, title: string) {
  await button(page, "Опыт").click();
  await page.getByRole("dialog").locator(".model-card").filter({ has: page.getByText(title, { exact: true }) }).click();
}

async function fillQuestion(page: Page) {
  await field(page, "Текст вопроса").fill("Во сколько раз изменится период?");
  await field(page, "Вариант 1").fill("В два");
  await field(page, "Вариант 2").fill("В четыре");
  await page.getByRole("radio", { name: "Верный ответ 1" }).check();
}

async function addImage(page: Page) {
  await button(page, "Картинка").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Файл изображения").setInputFiles({
    name: "point.png", mimeType: "image/png", buffer: png,
  });
  await dialog.getByLabel("Описание").fill("Точка");
  await button(page, "Вставить").click();
  return paper(page).getByRole("img", { name: "Точка" });
}

test.beforeEach(({ page }) => localRole(page, "admin"));

test("a QR question attaches to the selected slide and keeps its title and text", async ({ page }) => {
  await create(page);
  await field(page, "Текст слайда").fill("Пружина и груз");
  await button(page, "Вопрос с QR").click();
  await expect(slides(page)).toHaveCount(1);
  await expect(field(page, "Заголовок слайда")).toHaveValue("Лабораторная работа");
  await expect(field(page, "Текст слайда")).toHaveValue("Пружина и груз");
  await expect(field(page, "Текст вопроса")).toBeFocused();
  await fillQuestion(page);
  await button(page, "Вопрос с QR").click();
  await expect(field(page, "Текст вопроса")).toBeFocused();
  await expect(field(page, "Вариант 1")).toHaveValue("В два");
  await page.reload();
  await expect(field(page, "Текст вопроса")).toHaveValue("Во сколько раз изменится период?");
  await button(page, "Показ").click();
  await expect(paper(page)).toContainText("Пружина и груз");
  await expect(paper(page)).toContainText("Во сколько раз изменится период?");
  await expect(button(page, "Показать QR")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
});

test("removing the inline question keeps the cover and can be undone", async ({ page }) => {
  await create(page);
  await button(page, "Вопрос с QR").click();
  await fillQuestion(page);
  await button(page, "Удалить блок · Варианты ответа").click();
  await expect(field(page, "Текст вопроса")).toHaveCount(0);
  await expect(slides(page)).toHaveCount(1);
  await expect(paper(page).locator(".cover-art")).toBeVisible();
  await button(page, "Отменить").click();
  await expect(field(page, "Текст вопроса")).toHaveValue("Во сколько раз изменится период?");
  await expect(page.getByRole("radio", { name: "Верный ответ 1" })).toBeChecked();
});

test("the slide picker can still create a standalone QR question", async ({ page }) => {
  await create(page);
  await addSlide(page, "Вопрос с QR");
  await expect(slides(page)).toHaveCount(2);
  await expect(field(page, "Текст вопроса")).toBeVisible();
  await expect(field(page, "Заголовок слайда")).toHaveCount(0);
});

test("adding another experiment keeps both sets of controls after reload", async ({ page }) => {
  await create(page);
  await addExperiment(page, "Гармонический осциллятор · пружина");
  await page.getByRole("slider", { name: "Масса", exact: true }).fill("4");
  await addExperiment(page, "Щель и дифракционная решётка");
  await expect(slides(page)).toHaveCount(1);
  await expect(paper(page).locator(".slide-model")).toHaveCount(2);
  await page.reload();
  await expect(page.getByRole("slider", { name: "Масса", exact: true })).toHaveValue("4");
  await expect(paper(page).locator(".slide-model")).toHaveCount(2);
});

test("replace and remove target only the chosen experiment", async ({ page }) => {
  await create(page);
  await addExperiment(page, "Гармонический осциллятор · пружина");
  await addExperiment(page, "Щель и дифракционная решётка");
  const second = paper(page).locator(".slide-block:has(> .slide-model)").nth(1);
  await second.getByRole("button", { name: "Сменить опыт" }).click();
  await page.getByRole("dialog").locator(".model-card").filter({ has: page.getByText("Гармонический осциллятор · пружина", { exact: true }) }).click();
  await expect(page.getByRole("slider", { name: "Масса", exact: true })).toHaveCount(2);
  await second.getByRole("button", { name: "Сменить опыт" }).focus();
  await second.getByRole("button", { name: /^Удалить блок ·/ }).click();
  await expect(page.getByRole("slider", { name: "Масса", exact: true })).toHaveCount(1);
  await button(page, "Отменить").click();
  await expect(page.getByRole("slider", { name: "Масса", exact: true })).toHaveCount(2);
});

test("a photo is selected with a click and replaced with its own button", async ({ page }) => {
  await create(page);
  const image = await addImage(page);
  await image.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const replace = button(page, "Заменить изображение · Точка");
  await expect(replace).toBeVisible();
  await replace.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Файл изображения").setInputFiles({
    name: "wave.gif", mimeType: "image/gif", buffer: gif,
  });
  await expect(dialog.getByRole("img", { name: "Предпросмотр" })).toBeVisible();
  await button(page, "Применить").click();
  await expect(paper(page).getByRole("img")).toHaveCount(1);
  await expect(image).toBeVisible();
  const imageType = () => paper(page).evaluate(async (el) => {
    const src = el.querySelector("img")?.src;
    if (!src) return null;
    // Replacement revokes the previous object URL before the new image loads.
    const response = await fetch(src).catch(() => null);
    return response ? (await response.blob()).type : null;
  });
  await expect.poll(imageType).toBe("image/gif");
  await button(page, "Отменить").click();
  await expect.poll(imageType).toBe("image/png");
});

test("slide shortcuts paste after the selected slide and undo or redo the insertion", async ({ page }) => {
  await create(page);
  await addSlide(page);
  await field(page, "Заголовок слайда").fill("Исходный слайд");
  await slide(page, 1).press(clipboard + "+c");
  await slide(page, 0).click();
  await slide(page, 0).press(clipboard + "+v");
  await expect(slides(page)).toHaveCount(3);
  await expect(slide(page, 1)).toHaveAttribute("aria-current", "true");
  await field(page, "Заголовок слайда").fill("Моя копия");
  await expect(slide(page, 2)).toHaveAccessibleName(/Исходный слайд/);
  await button(page, "Отменить").click();
  await button(page, "Отменить").click();
  await expect(slides(page)).toHaveCount(2);
  await button(page, "Повторить").click();
  await expect(slides(page)).toHaveCount(3);
});

test("the slide menu copies a slide into a different lecture", async ({ page }) => {
  await create(page);
  await button(page, "Меню слайда 1").click();
  await button(page, "Копировать слайд").click();
  await create(page, "Новая лекция по физике");
  await button(page, "Меню слайда 1").click();
  await button(page, "Вставить скопированный слайд").click();
  await expect(slides(page)).toHaveCount(2);
  await expect(field(page, "Заголовок слайда")).toHaveValue("Лабораторная работа");
  await page.reload();
  await expect(slides(page)).toHaveCount(2);
});

test("copying an image block keeps the copied media and leaves the source intact", async ({ page }) => {
  await create(page);
  const image = await addImage(page);
  await image.click();
  await button(page, "Копировать блок · Изображение · блок 1").click();
  await addSlide(page);
  await slide(page, 1).press(clipboard + "+v");
  await expect(image).toBeVisible();
  await expect(slides(page)).toHaveCount(2);
  await slide(page, 0).click();
  await expect(image).toBeVisible();
});

test("formula blocks can be copied with the keyboard and edited independently", async ({ page }) => {
  await create(page);
  await button(page, "Формула").click();
  await field(page, "Формула").fill("F=ma");
  await field(page, "Формула").press("Enter");
  await button(page, "Переместить · Формула").press(clipboard + "+c");
  await addSlide(page);
  await button(page, "Вставить блок").click();
  await expect(field(page, "Формула · блок 1")).toHaveValue("F=ma");
  await field(page, "Формула · блок 1").fill("F=-kx");
  await slide(page, 0).click();
  await expect(paper(page).locator(".katex")).toBeVisible();
  await paper(page).locator(".equation-preview").click();
  await expect(field(page, "Формула")).toHaveValue("F=ma");
});

test("the editor preserves browser copy and paste inside text fields", async ({ page }) => {
  await create(page);
  const title = field(page, "Заголовок слайда");
  await title.press(clipboard + "+a");
  await title.press(clipboard + "+c");
  const text = field(page, "Текст слайда");
  await text.press(clipboard + "+v");
  await expect(text).toHaveValue("Лабораторная работа");
  await expect(slides(page)).toHaveCount(1);
});

test("cover waves keep their proportions when the slide grows and on a narrow screen", async ({ page }) => {
  await create(page);
  const art = paper(page).locator(".cover-art");
  const measure = async () => {
    const rect = (await art.boundingBox())!;
    return rect.width / rect.height;
  };
  await expect.poll(measure).toBeCloseTo(900 / 280, 1);
  await field(page, "Текст слайда").fill("Условие задачи.\n\n".repeat(36).trim());
  await expect.poll(measure).toBeCloseTo(900 / 280, 1);
  await page.setViewportSize({ width: 375, height: 740 });
  await expect.poll(measure).toBeCloseTo(900 / 280, 1);
});

test("local questions check answers in the slide and can switch back to QR", async ({ page }) => {
  await create(page);
  await button(page, "Вопрос без QR").click();
  await fillQuestion(page);
  await field(page, "Разбор ответа").fill("Период пропорционален корню из массы.");
  await page.reload();
  await expect(button(page, "Вопрос без QR")).toHaveAttribute("aria-pressed", "true");
  const calls: string[] = [];
  page.on("request", r => {
    if (/\/(rooms|check|attempt)(\/|$)/.test(r.url())) calls.push(r.url());
  });
  await button(page, "Показ").click();
  await expect(button(page, "Показать QR")).toHaveCount(0);
  const check = button(page, "Проверить ответ");
  await expect(check).toBeDisabled();
  await page.getByRole("radio").last().check();
  await check.click();
  await expect(paper(page)).toContainText("Неверно.");
  await expect(paper(page)).toContainText("Период пропорционален");
  await button(page, "Ещё раз").click();
  await expect(page.locator("input:checked")).toHaveCount(0);
  await page.getByRole("radio").first().check();
  await check.click();
  await expect(paper(page)).toContainText("Верно.");
  await expect(button(page, "К итогам")).toHaveCount(0);
  await button(page, "В редактор").click();
  await button(page, "Вопрос с QR").click();
  await expect(field(page, "Вариант 2")).toHaveValue("В четыре");
  await button(page, "Показ").click();
  await expect(button(page, "Показать QR")).toBeVisible();
  await expect(check).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("a local question can be removed from a standalone slide", async ({ page }) => {
  await create(page);
  await addSlide(page, "Вопрос без QR");
  await expect(button(page, "Вопрос без QR")).toHaveAttribute("aria-pressed", "true");
  await fillQuestion(page);
  await button(page, "Удалить блок · Варианты ответа").click();
  await page.reload();
  await expect(slides(page)).toHaveCount(2);
  await expect(button(page, "Вопрос без QR")).toHaveAttribute("aria-pressed", "false");
  await expect(field(page, "Заголовок слайда")).toHaveValue("Во сколько раз изменится период?");
});
