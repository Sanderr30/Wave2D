import { test, expect } from "@playwright/test";
import { teachingSteps } from "../src/platform/teaching";

for (const width of [1366, 390, 320, 1920]) {
  test(
    "every lecture step renders and stays navigable at " + width + "px",
    async ({ page }) => {
      test.setTimeout(300_000);
      await page.setViewportSize({
        width,
        height:
          width === 390
            ? 844
            : width === 320
              ? 640
              : width === 1920
                ? 1080
                : 768,
      });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const failures: string[] = [];
      const scroll: string[] = [];
      for (const [id, steps] of Object.entries(teachingSteps)) {
        await page.goto("/#show/" + id + "/0");
        const picker = page.getByRole("combobox", { name: "Этап лекции" });
        await expect(picker.locator("option")).toHaveCount(steps.length);
        for (const [i, step] of steps.entries()) {
          if (i) await picker.selectOption(String(i));
          await expect(page.locator("h1.slide-title")).toHaveText(step.title);
          if (step.kind === "scene")
            await expect(page.locator(".embedded-scene")).toBeVisible();
          if (step.kind === "experiment")
            await expect(page.locator(".slide-model")).toBeVisible();
          if (step.kind === "question") {
            await page.getByRole("button", { name: "Показать ответ" }).click();
            await expect(page.locator(".slide-description")).toContainText(
              step.answer,
            );
          }
          if (step.kind === "workshop")
            await expect(page.locator(".workshop").first()).toBeVisible();
          if (step.kind === "text")
            await expect(page.locator(".lesson-figure")).toBeVisible();
          const metrics = await page.evaluate(async () => {
            await document.fonts.ready;
            const area = document.querySelector<HTMLElement>(".studio-stage")!;
            // The fit observer runs after layout. Wait for the loaded font and a
            // stable sheet size instead of sampling one intermediate scale.
            let previous = "",
              stable = 0;
            for (let frame = 0; frame < 16 && stable < 3; frame++) {
              await new Promise((resolve) => requestAnimationFrame(resolve));
              const sheet = area.querySelector<HTMLElement>(".display-sheet")!;
              const signature = [
                sheet.offsetHeight,
                sheet.style.transform,
                area.scrollHeight,
                area.scrollWidth,
              ].join("/");
              stable = signature === previous ? stable + 1 : 0;
              previous = signature;
            }
            const issues: string[] = [];
            const sheet = area.querySelector<HTMLElement>(".display-sheet")!;
            const bounds = sheet.parentElement!.getBoundingClientRect();
            const rendered = sheet.getBoundingClientRect();
            if (
              rendered.bottom > bounds.bottom + 2 ||
              rendered.right > bounds.right + 2
            )
              issues.push("sheet clipped by viewport");
            for (const selector of [
              "html",
              ".studio-bar",
              ".slide-control",
              ".slide-paper",
              ".slide-content",
              ".slide-block",
              ".formula",
              ".studio-stage",
              ".slide-model",
              ".lesson-figure",
            ]) {
              for (const el of document.querySelectorAll<HTMLElement>(selector))
                if (el.scrollWidth > el.clientWidth + 3)
                  issues.push(
                    selector + " " + el.clientWidth + "/" + el.scrollWidth,
                  );
            }
            if (
              document.querySelector(".katex-error") ||
              /NaN|Infinity|undefined/.test(document.body.innerText)
            )
              issues.push("render");
            const empty = document.querySelectorAll("canvas");
            if (
              [...empty].some(
                (el) => el.clientHeight && (!el.width || !el.height),
              )
            )
              issues.push("empty canvas");
            return { issues, delta: area.scrollHeight - area.clientHeight };
          });
          const key = id + "/" + i;
          if (metrics.issues.length)
            failures.push(key + " " + metrics.issues.join(","));
          if (metrics.delta > 5 && width > 1000)
            scroll.push(key + " +" + metrics.delta);
        }
      }
      expect.soft(errors).toEqual([]);
      expect.soft(failures).toEqual([]);
      expect.soft(scroll).toEqual([]);
    },
  );
}
