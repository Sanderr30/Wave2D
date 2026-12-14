import { test, expect, type Page } from "@playwright/test";
import { experiments } from "../src/platform/models";
import { workshops } from "../src/platform/workshops";
import { course } from "../src/platform/course";
import { syllabus } from "../src/platform/syllabus";

async function rendered(page: Page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const issues: string[] = [];
    const width = innerWidth;
    const main = document.querySelector<HTMLElement>("main")!;
    if (!main || main.getBoundingClientRect().width < Math.min(300, width - 42))
      issues.push("narrow");
    if (document.documentElement.scrollWidth > width + 2)
      issues.push("page " + document.documentElement.scrollWidth);
    const bad = main.querySelector(".katex-error");
    if (bad || /NaN|Infinity|undefined/.test(main.innerText))
      issues.push("render");
    for (const element of main.querySelectorAll<HTMLElement>(
      "button,a,summary,input,h1,.plot-tools,.workshop-readings",
    )) {
      const r = element.getBoundingClientRect();
      if (
        !r.width ||
        !r.height ||
        element.closest(
          ".reference-search,.studio-dialog,.slide-strip,.version-list",
        )
      )
        continue;
      if (
        r.left < -4 ||
        r.right > width + 4 ||
        (element.scrollWidth > element.clientWidth + 6 &&
          element.clientWidth > 0 &&
          element.tagName === "BUTTON")
      )
        issues.push(
          element.tagName +
            " " +
            (element.innerText || element.className).slice(0, 30) +
            " " +
            Math.round(r.left) +
            "…" +
            Math.round(r.right),
        );
    }
    return issues;
  });
}

for (const width of [320, 820, 1280]) {
  test(
    "course outlines, all topic pages, diagrams, workshops and experiments at " +
      width +
      "px",
    async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height: width === 320 ? 690 : 810 });
      const failures: string[] = [];
      page.on("pageerror", (error) => failures.push(error.message));
      async function check(path: string) {
        await expect(page.locator("main h1").first()).toBeVisible();
        const issues = await rendered(page);
        if (issues.length) failures.push(path + ": " + issues.join(", "));
      }
      for (const path of [
        "course",
        "program",
        "topics",
        "presentations",
        "practice",
        "reference",
        "credits",
        "saved",
        "sandbox",
        "lab",
      ]) {
        await page.goto("/#" + path);
        await check(path);
      }
      for (const [kind, list] of [
        ["materials", syllabus],
        ["lecture", course],
      ] as const) {
        for (const item of list) {
          const path = kind + "/" + item.id;
          await page.goto("/#" + path);
          await expect(page.locator("main h1").first()).toContainText(
            item.title,
          );
          await check(path);
        }
      }
      for (const w of workshops) {
        await page.goto("/#sandbox");
        await page
          .locator('a.sandbox-card[href="#sandbox/' + w.id + '"]')
          .click();
        const scene = page.locator(".workshop").first();
        await expect(scene).toBeVisible();
        await scene
          .getByRole("button", { name: "Сбросить", exact: true })
          .click();
        await scene.locator(".workshop-toolbar .button.primary").click();
        await check("sandbox/" + w.id);
        const settings = scene.getByRole("button", {
          name: "Параметры",
          exact: true,
        });
        if (await settings.isVisible()) {
          await settings.click();
          await check(w.id + "/settings");
        }
        const slider = scene.getByRole("slider").first();
        if (await slider.isVisible()) {
          await slider.press("End");
          await expect(slider).toHaveValue((await slider.getAttribute("max"))!);
        }
      }
      await page.goto("/#sandbox/quantum");
      await page.getByRole("button", { name: "2D", exact: true }).click();
      await page.getByRole("button", { name: "Барьер V = 60" }).click();
      await check("quantum");
      await page.getByRole("button", { name: "Один шаг" }).click();
      for (const model of experiments) {
        await page.goto("/#lab");
        await page.locator('a.lab-card[href="#lab/' + model.id + '"]').click();
        const run = page.locator(".plot-run");
        await expect(run).toBeVisible();
        await run.click();
        await expect(run).toHaveText("Пауза");
        await run.click();
        await check("lab/" + model.id);
      }
      expect(failures).toEqual([]);
    },
  );
}
