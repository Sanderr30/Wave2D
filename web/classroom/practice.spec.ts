import { test, expect } from "@playwright/test";

// Keep a separate answer sheet. Reading quiz.correct here would mask a wrong key.
const answers = {
  induction: [
    "Нет, поток не меняется",
    "Изменит знак, сохранив модуль",
    "1,25 В",
  ],
  rl: ["Ток постепенно затухает", "Увеличится вдвое", "0,25 А"],
  resonance: [
    "Нет, потери ограничивают отклик",
    "Отстаёт на четверть периода",
    "Компенсирует потери на трение",
  ],
  coherence: ["Нет, останется сумма интенсивностей", "Уменьшится вдвое", "0,4"],
  polarizers: ["Да, I / I₀ = 1/8", "I₀/2", "Ноль"],
  superposition: [
    "Нет, меняется только общая фаза",
    "Единице во всё время",
    "Ничего",
  ],
  selector: [
    "Нет, обе силы всё равно компенсируются",
    "Остаётся постоянной",
    "2",
  ],
  quantum: [
    "Плотность вероятности |ψ(x,y)|²",
    "Да, из-за туннелирования",
    "Поглощающий слой удаляет выходящий пакет",
    "В пределе широкого барьера экспоненциально уменьшается",
  ],
};

for (const [id, correct] of Object.entries(answers)) {
  test("self-check with wrong answers and retry in " + id, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("./#practice");
    await expect(page.locator('main a[href^="#practice/"]')).toHaveCount(
      Object.keys(answers).length,
    );
    await page.locator('a[href="#practice/' + id + '"]').click();
    await expect(page.getByRole("radiogroup")).toHaveCount(0);
    await page.getByRole("button", { name: "Начать тест" }).click();
    const groups = page.getByRole("radiogroup");
    const submit = page.getByRole("button", { name: "Проверить ответы" });
    const status = page.locator(".test-results h1");
    const next = page.getByRole("button", { name: "Далее" });
    await expect(groups).toHaveCount(1);
    const finish = page.getByRole("button", { name: "Завершить тест" });
    await expect(
      page.getByRole("combobox", { name: "Когда показывать разбор" }),
    ).toHaveCount(0);
    await expect(finish).toHaveCount(0);
    for (const [i, value] of correct.entries()) {
      if (i) await next.click();
      await expect(submit).toHaveCount(0);
      await groups
        .locator("label")
        .filter({ hasNotText: value })
        .first()
        .click();
      await expect(page.locator(".quiz-explanation")).toHaveCount(0);
    }
    await expect(finish).toBeInViewport();
    await finish.click();
    await expect(
      page.getByRole("heading", { name: "Завершение теста" }),
    ).toBeInViewport();
    await expect(submit).toBeInViewport();
    await submit.click();
    await expect(status).toHaveText("Верно 0 из " + correct.length);
    await expect(status).toBeInViewport();
    await expect(page.locator(".review-row").first()).toBeInViewport();
    for (const [i, value] of correct.entries()) {
      await expect(
        page.locator(".review-row").nth(i).locator(".quiz-explanation"),
      ).toContainText("Верный ответ — " + value);
    }
    await page.locator(".review-row").first().click();
    for (const [i] of correct.entries()) {
      if (i) await next.click();
      await expect(groups.getByRole("radio").first()).toBeDisabled();
    }
    await page.getByRole("button", { name: "Итоги" }).click();
    await page.getByRole("button", { name: "Пройти ещё раз" }).click();
    await expect(page.locator(".quiz-explanation, input:checked")).toHaveCount(
      0,
    );
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    for (const [i, name] of correct.entries()) {
      if (i) await next.click();
      await expect(page.locator("input:checked")).toHaveCount(0);
      await groups.getByRole("radio", { name, exact: true }).check();
    }
    await expect(finish).toBeInViewport();
    await finish.click();
    await expect(
      page.getByRole("heading", { name: "Завершение теста" }),
    ).toBeInViewport();
    await expect(submit).toBeInViewport();
    await submit.click();
    await expect(status).toHaveText(
      "Верно " + correct.length + " из " + correct.length,
    );
    await expect(status).toBeInViewport();
    await expect(page.locator(".review-row.right")).toHaveCount(correct.length);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
    await page.getByRole("link", { name: "Открыть опыт" }).click();
    await expect(page).toHaveURL(new RegExp("#sandbox/" + id + "$"));
    await expect(
      page.locator(id === "quantum" ? "main canvas" : "main .workshop").first(),
    ).toBeVisible();
  });
}
