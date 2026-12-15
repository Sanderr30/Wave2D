import { localRole } from "../tests/localRole";
test.beforeEach(async ({ page }) => localRole(page, "teacher"));
import { audienceRoute } from "../tests/audienceRoute";
import { expect, test, type Page } from "@playwright/test";
import { investigations } from "../private/investigations";
import { workshops } from "../src/platform/workshops";

// Expected answers are independent of the client catalog. Numeric relationships
// for both configurations are checked separately in tests/investigations.test.ts.
const reference: Record<string, string> = {
  "measure-selector": "v = 2 м/с",
  "measure-emf": "Модуль удваивается, знак прежний",
  "measure-current": "В цепи с 0,5 Гн",
  "measure-resonance": "Уменьшится вдвое",
  "measure-spacing": "Уменьшится вдвое",
  "measure-contrast": "Только видность",
  "measure-filter": "0 и 0,125 I₀",
  "measure-symmetry": "Интенсивности равны",
  "measure-phase": "От левой половины к правой",
};

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function fits(page: Page) {
  const overflow = await page.evaluate(() => {
    const elements = [
      document.documentElement,
      ...document.querySelectorAll(
        ".room-prompt, .room-vote, .room-board, .room-vote .room-option, .room-join",
      ),
    ];
    return elements
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => [el.tagName, el.className, el.clientWidth, el.scrollWidth]);
  });
  expect.soft(overflow).toEqual([]);
}

for (const workshop of workshops) {
  test(
    "student and lecturer complete " + workshop.id,
    async ({ page: teacher, browser, browserName, baseURL }) => {
      const tasks = investigations[workshop.id];
      const errors: string[] = [];
      await teacher.setViewportSize({ width: 1280, height: 720 });
      teacher.on("pageerror", (e) => errors.push(e.message));
      await teacher.goto("./" + audienceRoute(workshop.lesson, tasks[0].id));
      await expect(teacher.locator(".audience-task")).toContainText(
        tasks[0].prompt,
      );
      await button(teacher, "Выбрать слайд").click();
      const jumps = teacher.locator(".jump-grid");
      const qr = jumps.getByRole("button", { name: "QR · " + workshop.title });
      await expect(qr).toHaveCount(tasks.length);
      await expect(qr.first()).toBeVisible();
      // The jump menu uses topics. Future prompts are private until opened.
      for (const task of tasks)
        await expect(jumps).not.toContainText(task.prompt);
      await teacher.keyboard.press("Escape");
      await button(teacher, "Показать QR").click();
      const dialog = teacher.locator(".audience-live");
      const link = dialog.getByRole("link", { name: "Ссылка для участников" });
      await expect(link).toBeVisible();
      const href = (await link.getAttribute("href"))!;
      expect(href.split("#")[0]).toBe(baseURL);
      expect(href).toMatch(/#classroom\/[A-F0-9]{6}$/);
      const student = await browser.newPage({
        viewport: { width: 320, height: 640 },
        hasTouch: true,
        isMobile: browserName !== "firefox",
      });
      student.on("pageerror", (e) => errors.push(e.message));
      try {
        await student.goto(href);
        await expect(student.getByRole("radio").first()).toBeEnabled();
        await expect(student.locator(".teacher-controls")).toHaveCount(0);
        for (const [i, task] of tasks.entries()) {
          await test.step(task.id, async () => {
            const correct = reference[task.id];
            await expect(student.locator(".room-prompt")).toHaveText(
              task.prompt,
            );
            await expect(student.locator(".room-heading")).toContainText(
              "Задание " + (i + 1) + " · Приём ответов открыт",
            );
            await expect(
              student.getByRole("button", {
                name: /^Выставить|Записать показание/,
              }),
            ).toHaveCount(0);
            await expect(
              student.locator(".room-investigation, .room-measurements"),
            ).toHaveCount(0);
            await expect(student.locator(".room-prompt")).toBeInViewport();
            await expect(student.locator("input:checked")).toHaveCount(0);
            const submit = button(student, "Отправить ответ");
            const choice = student.getByRole("radio", {
              name: correct,
              exact: true,
            });
            await expect(choice).toBeEnabled();
            await expect(
              student.locator(".vote-count,.quiz-explanation"),
            ).toHaveCount(0);
            if (i === 0)
              await expect(button(student, "Участвовать")).toBeVisible();
            else await expect(submit).toBeDisabled();
            await choice.check();
            await expect(submit).toBeEnabled();
            await fits(student);
            await submit.click();
            await expect(
              student.getByText("Ответ принят.", { exact: true }),
            ).toBeVisible();
            await expect(
              dialog.getByText("Участников: 1 · Ответов: 1"),
            ).toBeVisible();
            const votes = task.options.map((option) =>
              option === correct ? "1" : "0",
            );
            await expect(dialog.locator(".vote-count")).toHaveText(votes);
            const slide = teacher.locator(".display-bounds");
            const widthBefore = (await slide.boundingBox())!.width;
            await button(
              teacher,
              "Закрыть голосование и показать ответ",
            ).click();
            for (const view of [dialog, student]) {
              await expect(view.locator(".quiz-explanation strong")).toHaveText(
                "Верный ответ: " + correct,
              );
              await expect(view.locator(".quiz-explanation")).toContainText(
                task.explanation,
              );
              await expect(view.locator(".vote-count")).toHaveText(votes);
            }
            await expect(
              student.getByRole("radio", { checked: true }),
            ).toBeDisabled();
            await expect(button(teacher, "Скачать результаты")).toBeInViewport({
              ratio: 0.98,
            });
            await expect(dialog.locator(".room-prompt")).toBeInViewport({
              ratio: 0.98,
            });
            if (workshop.id === "polarizers" && i === 0) {
              await expect
                .poll(async () => (await slide.boundingBox())!.width)
                .toBeGreaterThan(widthBefore * 0.96);
            }
            await fits(student);
            if (i + 1 < tasks.length) {
              await dialog.getByRole("combobox").selectOption(tasks[i + 1].id);
              await button(teacher, "Начать следующий вопрос").click();
              await expect(link).toHaveAttribute("href", href);
            }
          });
        }
      } finally {
        await student.close();
      }
      expect(errors).toEqual([]);
    },
  );
}
