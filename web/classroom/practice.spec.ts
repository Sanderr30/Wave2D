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
    await page.goto("/#practice");
    await expect(
      page.locator('.practice-grid a[href^="#practice/"]'),
    ).toHaveCount(Object.keys(answers).length);
    await page.locator('a[href="#practice/' + id + '"]').click();
    const groups = page.getByRole("group");
    const submit = page.getByRole("button", { name: "Проверить ответы" });
    const status = page.locator(".practice-meta [role=status]");
    await expect(groups).toHaveCount(correct.length);
    await expect(submit).toBeInViewport();
    for (const [i, value] of correct.entries()) {
      await expect(submit).toBeDisabled();
      await groups
        .nth(i)
        .locator("label")
        .filter({ hasNotText: value })
        .first()
        .click();
    }
    await submit.click();
    await expect(status).toHaveText("Верно 0 из " + correct.length);
    await expect(status).toBeInViewport();
    await expect(groups.first().locator("legend")).toBeInViewport();
    for (const [i, value] of correct.entries()) {
      await expect(groups.nth(i).locator(".quiz-explanation")).toContainText(
        "Верный ответ: " + value,
      );
      await expect(groups.nth(i).getByRole("radio").first()).toBeDisabled();
    }
    await page.getByRole("button", { name: "Пройти ещё раз" }).click();
    await expect(page.locator(".quiz-explanation, input:checked")).toHaveCount(
      0,
    );
    await expect(groups.first().locator("legend")).toBeInViewport();
    for (const [i, name] of correct.entries())
      await groups.nth(i).getByRole("radio", { name, exact: true }).check();
    await submit.click();
    await expect(status).toHaveText(
      "Верно " + correct.length + " из " + correct.length,
    );
    await expect(status).toBeInViewport();
    await expect(page.getByText("Верно.", { exact: true })).toHaveCount(
      correct.length,
    );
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
