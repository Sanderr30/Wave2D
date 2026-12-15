import { audienceRoute } from "../tests/audienceRoute";
import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("one class survives reload, a lost response, two tabs, unsent edits and a rerun", async ({
  page: teacher,
  browser,
  baseURL,
}) => {
  await teacher.goto("./?from=projector" + audienceRoute(14));
  await button(teacher, "Показать QR").click();
  const link = teacher.getByRole("link", { name: "Ссылка для участников" });
  await expect(link).toBeVisible();
  const href = (await link.getAttribute("href"))!;
  expect.soft(href.split("#")[0]).toBe(baseURL);

  const context = await browser.newContext({
    viewport: { width: 375, height: 740 },
  });
  try {
    const student = await context.newPage();
    await student.goto(href);
    await button(student, "Участвовать").click();
    await button(student, "Выставить 0 °").click();
    await button(student, "Записать показание").click();
    await student.reload();
    await expect(student.locator("tbody tr td:last-child")).toHaveText([
      "0,32 L",
      "—",
    ]);
    await expect(student.getByRole("radio").first()).toBeDisabled();
    await button(student, "Выставить 180 °").click();
    await button(student, "Записать показание").click();
    const votes = teacher.locator(".vote-count");
    const options = student.getByRole("radio");
    await options.nth(2).check();

    // Let the real server accept the vote, but lose the response on its way back.
    await student.route(
      "**/api/classroom/rooms/*/answer",
      async (route) => {
        await route.fetch();
        await route.abort("internetdisconnected");
      },
      { times: 1 },
    );
    await button(student, "Отправить ответ").click();
    await expect(votes).toHaveText(["0", "0", "1"]);
    await expect(
      student.getByText("Ответ принят.", { exact: true }),
    ).toBeVisible();
    await expect(student.locator(".room-error")).toHaveCount(0);

    const other = await context.newPage();
    await other.goto(href);
    await expect(other.getByRole("radio").nth(2)).toBeChecked();
    await other.getByRole("radio").nth(1).check();
    await button(other, "Изменить ответ").click();
    await expect(options.nth(1)).toBeChecked();
    await expect(votes).toHaveText(["0", "1", "0"]);
    await expect(teacher.getByText("Участников: 1 · Ответов: 1")).toBeVisible();

    await options.first().check();
    await expect(
      student.getByText("Ответ принят.", { exact: true }),
    ).toHaveCount(0);
    await expect(student.getByText(/Изменение не отправлено/)).toBeVisible();
    await context.setOffline(true);
    await expect(student.locator(".room-error")).toContainText(
      "Не удалось связаться",
    );
    await expect(button(student, "Изменить ответ")).toBeDisabled();
    await button(teacher, "Закрыть голосование и показать ответ").click();
    await context.setOffline(false);
    await expect(student.getByText(/Верный ответ:/)).toBeVisible();
    await expect(options.nth(1)).toBeChecked();
    await expect(options.nth(1)).toBeDisabled();
    await expect(student.locator(".room-error")).toHaveCount(0);

    await button(teacher, "Повторить задание").click();
    await expect(link).toHaveAttribute("href", href);
    await expect(student.locator(".room-heading")).toContainText("Задание 2");
    await expect(teacher.getByText("Участников: 1 · Ответов: 0")).toBeVisible();
    await expect(student.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(student.locator("tbody tr td:last-child")).toHaveText([
      "—",
      "—",
    ]);
    await student.reload();
    await expect(student.locator("tbody tr td:last-child")).toHaveText([
      "—",
      "—",
    ]);
    await expect(button(student, "Отправить ответ")).toBeDisabled();
    await button(teacher, "Закрыть голосование и показать ответ").click();
    await expect(student.getByText("Вы не отправили ответ.")).toBeVisible();
  } finally {
    await context.close();
  }
});
