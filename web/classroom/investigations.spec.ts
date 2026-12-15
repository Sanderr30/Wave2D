import { audienceRoute } from "../tests/audienceRoute";
import { expect, test, type Page } from "@playwright/test";
import { investigations } from "../src/platform/investigations";
import { workshops } from "../src/platform/workshops";

// Reference readings in the actual table's units, independently of workshopReading.
// Each tuple gives the two displayed values and the expected explanation's answer.
const reference: Record<string, [string, string, string]> = {
  "measure-selector": ["0,919", "0", "v = 2"],
  "measure-emf": ["-0,75 В", "-1,5 В", "Модуль удваивается, знак прежний"],
  "measure-current": ["0,216 А", "0,158 А", "В цепи с 0,5 Гн"],
  "measure-resonance": ["0,5 м", "0,25 м", "Уменьшится вдвое"],
  "measure-spacing": ["5,5 мм", "2,75 мм", "Уменьшится вдвое"],
  "measure-contrast": ["1", "0,5", "Только видность"],
  "measure-filter": ["0 I₀", "0,125 I₀", "0 и 0,125 I₀"],
  "measure-symmetry": ["0,094 I₀", "0,094 I₀", "Интенсивности равны"],
  "measure-phase": ["0,32 L", "0,68 L", "От левой половины к правой"],
};

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function record(page: Page, index: number, expected: string) {
  const target = page.getByRole("button", { name: /^Выставить / }).nth(index);
  await target.click();
  await expect(target).toHaveAttribute("aria-pressed", "true");
  await button(page, "Записать показание").click();
  await expect(page.locator("tbody tr td:nth-child(2)").nth(index)).toHaveText(
    expected,
  );
}

async function fits(page: Page) {
  const overflow = await page.evaluate(() => {
    const elements = [
      document.documentElement,
      ...document.querySelectorAll(
        ".room-investigation, .room-vote, .room-measurements, .room-vote .quiz-choice",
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
      teacher.on("pageerror", (e) => errors.push(e.message));
      await teacher.goto("./" + audienceRoute(workshop.lesson, tasks[0].id));
      await expect(teacher.locator(".audience-task")).toContainText(
        tasks[0].prompt,
      );
      await button(teacher, "Выбрать слайд").click();
      const jumps = teacher.locator(".jump-grid");
      for (const task of tasks)
        await expect(
          jumps.getByRole("button", { name: "QR · " + task.prompt }),
        ).toBeVisible();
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
        await button(student, "Участвовать").click();
        await expect(student.locator(".teacher-controls")).toHaveCount(0);
        for (const [i, task] of tasks.entries()) {
          await test.step(task.id, async () => {
            const [a, b, correct] = reference[task.id];
            await expect(student.locator(".room-prompt")).toHaveText(
              task.prompt,
            );
            await expect(student.locator(".room-heading")).toContainText(
              "Задание " + (i + 1) + " · Приём ответов открыт",
            );
            await expect(
              student.locator("tbody tr td:nth-child(2)"),
            ).toHaveText(["—", "—"]);
            await expect(student.locator(".room-prompt")).toBeInViewport();
            await expect(student.locator("input:checked")).toHaveCount(0);
            const submit = button(student, "Отправить ответ");
            const choice = student.getByRole("radio", {
              name: correct,
              exact: true,
            });
            await expect(choice).toBeDisabled();
            await expect(submit).toBeDisabled();
            await expect(
              student.locator(".vote-count, .quiz-explanation"),
            ).toHaveCount(0);
            // Reverse the order, then record the same setting twice.
            await record(student, 1, b);
            await button(student, "Записать показание").click();
            await expect(choice).toBeDisabled();
            await expect(submit).toBeDisabled();
            await record(student, 0, a);
            if (task.id === "measure-contrast")
              await expect(
                student.locator("tbody tr td:nth-child(3)"),
              ).toHaveText(["3,667 мм", "3,667 мм"]);
            await expect(submit).toBeDisabled();
            await choice.check();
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
