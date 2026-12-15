import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { experiments } from "../src/platform/models";
import { workshops } from "../src/platform/workshops";
import { teachingSteps } from "../src/platform/teaching";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1366, height: 768 });
});

async function diagramErrors(page: Page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const issues: string[] = [];
    for (const svg of document.querySelectorAll<SVGSVGElement>(
      ".plot-wrap svg,svg.physics-drawing,svg.mini-scene,svg.atomic-diagram,svg.optics-diagram",
    )) {
      if (!svg.getBoundingClientRect().width) continue;
      const view = svg.viewBox.baseVal;
      if (/NaN|Infinity|undefined/.test(svg.outerHTML))
        issues.push("invalid coordinate");
      for (const text of svg.querySelectorAll("text")) {
        if (!text.getBoundingClientRect().width || text.closest("[transform]"))
          continue;
        const b = text.getBBox();
        if (
          b.x < view.x - 2 ||
          b.y < view.y - 2 ||
          b.x + b.width > view.x + view.width + 2 ||
          b.y + b.height > view.y + view.height + 2
        )
          issues.push(
            text.textContent + " outside " + view.width + " × " + view.height,
          );
      }
    }
    const body = document.querySelector("main");
    if (body && /NaN|Infinity|undefined/.test(body.innerText))
      issues.push("invalid reading");
    return issues;
  });
}

test("all laboratory controls reach both advertised limits and produce finite curves", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const e of experiments) {
    await page.goto("/#lab/" + e.id);
    const settings = page.locator(".experiment-settings");
    const cursor = page.getByRole("slider", { name: "Положение маркера" });
    await expect(settings.getByRole("slider")).toHaveCount(e.controls.length);
    for (const edge of ["min", "max"] as const) {
      const key = edge === "min" ? "Home" : "End";
      for (const control of e.controls) {
        const slider = settings.getByRole("slider", {
          name: control.label,
          exact: true,
        });
        await slider.press(key);
        expect(
          Number(await slider.inputValue()),
          e.id + "/" + control.key,
        ).toBeCloseTo(control[edge], 8);
      }
      await cursor.press(key);
      const data = await page.locator(".plot-wrap svg").evaluate((svg) => ({
        points: svg.querySelectorAll("circle").length,
        path: svg
          .querySelector("path[stroke-linejoin=round]")
          ?.getAttribute("d"),
      }));
      expect(data.points).toBe(e.id === "spectrum" ? 9 : 1);
      expect(data.path?.length).toBeGreaterThan(30);
      for (const problem of await diagramErrors(page))
        errors.push(e.id + "/" + edge + ": " + problem);
    }
    await page.getByRole("button", { name: "Сбросить", exact: true }).click();
    for (const control of e.controls)
      expect(
        Number(
          await settings
            .getByRole("slider", { name: control.label, exact: true })
            .inputValue(),
        ),
      ).toBeCloseTo(control.initial, 8);
  }
  expect(errors).toEqual([]);
});

test("all workshop controls update the apparatus, including at the limits", async ({
  page,
}) => {
  const errors: string[] = [];
  for (const w of workshops) {
    await page.goto("/#sandbox/" + w.id);
    const scene = page.locator(".workshop").first();
    await expect(
      scene.locator(".workshop-readings strong").first(),
    ).toBeVisible();
    for (const key of ["Home", "End"]) {
      for (const c of w.controls) {
        const slider = scene.getByRole("slider", {
          name: c.label,
          exact: true,
        });
        await slider.press(key);
        expect(
          Number(await slider.inputValue()),
          w.id + "/" + c.key,
        ).toBeCloseTo(key === "Home" ? c.min : c.max, 8);
      }
      for (const problem of await diagramErrors(page))
        errors.push(w.id + "/" + key + ": " + problem);
    }
  }
  expect(errors).toEqual([]);
});

test("a mobile diagram enlarges in place, responds to time and keeps the selected parameters", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 688 });
  await page.goto("/#sandbox/superposition");
  const phase = page.getByRole("slider", {
    name: "Начальная относительная фаза",
  });
  await phase.press("ArrowRight");
  await expect(phase).toHaveValue("5");
  const open = page.getByRole("button", { name: "Увеличить схему" });
  await open.focus();
  await open.press("Enter");
  const dialog = page.getByRole("dialog", {
    name: "Два состояния в одной яме",
  });
  await expect(dialog).toBeVisible();
  const drawing = dialog.locator("svg.physics-drawing");
  const label = drawing.locator("text").first();
  await expect
    .poll(async () => (await label.boundingBox())!.height)
    .toBeGreaterThanOrEqual(13);
  const position = drawing.locator("text").filter({ hasText: "⟨x⟩" });
  const before = await position.textContent();
  expect(before).toBeTruthy();
  await dialog.getByRole("button", { name: "Запустить" }).click();
  await expect(position).not.toHaveText(before!);
  await dialog.getByRole("button", { name: "Пауза" }).click();
  const paused = await position.textContent();
  await dialog.getByRole("button", { name: "По размеру экрана" }).click();
  await expect
    .poll(async () => (await drawing.boundingBox())!.width)
    .toBeLessThanOrEqual(320);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await expect(phase).toHaveValue("5");
  await expect(
    page
      .locator(".workshop-stage svg.physics-drawing text")
      .filter({ hasText: "⟨x⟩" }),
  ).toHaveText(paused!);
});

test("worked examples use their own measured points and figures", async ({
  page,
}) => {
  const errors: string[] = [];
  for (const [lesson, steps] of Object.entries(teachingSteps)) {
    for (const [i, s] of steps.entries()) {
      if (
        s.kind !== "text" ||
        s.id.startsWith("task-") ||
        !(
          s.id === "example-0" ||
          [
            "quarter-wave",
            "cyclotron",
            "zeeman",
            "franck",
            "radial",
            "damping",
            "mechanical",
            "packet",
            "uncertainty",
            "phase-shift",
            "refraction",
            "doppler",
            "grating",
            "film",
            "solenoid",
            "toroid",
          ].includes(s.visual)
        )
      )
        continue;
      await page.goto("/#show/" + lesson + "/" + i);
      await expect(page.locator("h1.slide-title")).toHaveText(s.title);
      await expect(page.locator(".lesson-figure")).toBeVisible();
      if (s.visual === "plot") {
        await expect(
          page.locator(".lesson-plot .figure-caption"),
        ).toContainText("→");
        if (lesson === "6")
          await expect(page.locator(".figure-caption")).toContainText("1,25 м");
        if (lesson === "15")
          await expect(page.locator(".figure-caption")).toContainText("0,4");
      }
      for (const problem of await diagramErrors(page))
        errors.push(lesson + "/" + s.id + ": " + problem);
    }
  }
  expect(errors).toEqual([]);
});

test("lecture optics: pulse length, polarizer, partial polarization and Brewster angle", async ({
  page,
}) => {
  await page.goto("/#polarization/pulse");
  await page.locator(".polar-slider input").press("End");
  await expect(page.locator(".polar-reading")).toContainText("0.899");
  await page.locator(".polar-slider input").press("Home");
  await expect(page.locator(".polar-reading")).toContainText("0.060");
  await page.goto("/#polarization/malus");
  const input = page.locator(".polar-slider input").first();
  for (const [angle, reading] of [
    ["0", "100.0"],
    ["45", "50.0"],
    ["90", "0.0"],
    ["135", "50.0"],
  ]) {
    await input.fill(angle);
    await expect(page.locator(".polar-reading strong")).toHaveText(
      new RegExp("^" + reading.replace(".", "\\.") + "%"),
    );
  }
  await page.goto("/#polarization/partial");
  await page.locator(".polar-slider input").last().press("Home");
  for (const angle of ["0", "90", "180"]) {
    await input.fill(angle);
    await expect(page.locator(".polar-reading")).toContainText("50.0%");
  }
  await page.goto("/#polarization/nicol");
  await expect(page.locator(".nicol-diagram")).toBeVisible();
  expect(await diagramErrors(page)).toEqual([]);
  await page.goto("/#polarization/brewster");
  for (const key of ["Home", "End"]) {
    await page.locator(".polar-slider input").last().press(key);
    await input.press(key);
    await page
      .getByRole("button", { name: "Установить угол Брюстера" })
      .click();
    const theta = (Math.atan(key === "Home" ? 1.1 : 2) * 180) / Math.PI;
    expect(Number(await input.inputValue())).toBeCloseTo(theta, 2);
    await expect(page.locator(".optics-diagram")).toContainText("p · 0.00%");
    expect(await diagramErrors(page)).toEqual([]);
  }
});

test("lecture atomic scenes cover all spectral series, both gradients, and allowed magnetic branches", async ({
  page,
}) => {
  await page.goto("/#atomic/spectra");
  const choices = page.locator(".atomic-select select");
  for (let n = 2; n <= 6; n++) {
    await choices.first().selectOption(String(n));
    for (let m = 1; m < n; m++) {
      await choices.last().selectOption(String(m));
      const nm = 1e9 / (10973731.568157 * (1 / m ** 2 - 1 / n ** 2));
      await expect(page.locator(".atomic-reading strong")).toContainText(
        nm.toFixed(1),
      );
      await expect(page.locator("[data-wavelength]")).toHaveCount(6 - m);
      expect(await diagramErrors(page)).toEqual([]);
    }
  }
  await page.goto("/#atomic/spin");
  const range = page.locator(".atomic-range input");
  for (const g of [-1, 0, 1]) {
    await range.fill(String(g));
    const hits = await page
      .locator(".atomic-diagram ellipse")
      .evaluateAll((els) => els.map((e) => Number(e.getAttribute("cy"))));
    expect(hits).toEqual([175 - 95 * g, 175 + 95 * g]);
    expect(await diagramErrors(page)).toEqual([]);
  }
  await page.goto("/#atomic/zeeman");
  await range.press("End");
  for (const [i, count] of [3, 0, 9, 0].entries()) {
    await choices.selectOption(String(i));
    await expect(page.locator("[data-transition]")).toHaveCount(count);
    await expect(page.locator(".transition-status")).toHaveText(
      count ? "E1 разрешён" : "E1 запрещён",
    );
    expect(await diagramErrors(page)).toEqual([]);
  }
});

test("the slit lecture stops and resumes at a single solver step and displays the actual time", async ({
  page,
}) => {
  await page.goto("/#double-slit");
  const scene = page.locator(".embedded-quantum");
  const end = scene.getByLabel("Конечное t");
  const clock = scene.locator(".time-readout");
  const play = scene.getByRole("button", {
    name: "Воспроизвести",
    exact: true,
  });
  const width = scene.getByRole("slider", { name: "Ширина щелей" });
  await expect(scene.locator(".stage canvas")).toBeVisible();
  await expect(clock).toHaveText("t = 0.000");
  for (const limit of ["0.001", "0.003"]) {
    await end.fill(limit);
    await end.press("Enter");
    await play.click();
    await expect(clock).toHaveText("t = " + limit);
    await expect(play).toBeVisible();
  }
  await width.fill("0");
  await expect(clock).toHaveText("t = 0.000");
  await expect(scene.locator(".slit-control-row output")).toHaveText("0.00");
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        scene.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const controls = el.querySelectorAll(
            ".slit-control-row > *, .time-readout, .simulation-controls",
          );
          return (
            [...controls].every((item) => {
              const rect = item.getBoundingClientRect();
              return (
                rect.left >= box.left - 1 &&
                rect.right <= box.right + 1 &&
                rect.height > 0
              );
            }) && box.width <= window.innerWidth
          );
        }),
      )
      .toBe(true);
  }
});

test("quantum lab uses the same timed density for 3D, the plan, CSV and restored complex state", async ({
  page,
}, info) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#sandbox/quantum");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const readouts = page.locator(".quantum-readings strong");
  await expect(readouts.nth(1)).toHaveText("0,289");
  for (const [name, key] of [
    ["Средний импульс", "End"],
    ["Ширина σx", "Home"],
    ["Ширина σy", "Home"],
  ]) {
    await page.getByRole("slider", { name, exact: true }).press(key);
  }
  await expect(readouts.nth(1)).toHaveText("0,758");
  await button("Оба вида").click();
  const views = page.locator(".surface-canvas");
  await expect(views).toHaveCount(2);
  const clock = page.locator(".quantum-lab .model-chip");
  await button("Запустить").click();
  await expect
    .poll(
      async () => Number((await clock.innerText()).slice(4).replace(",", ".")),
      { timeout: 20_000 },
    )
    .toBeGreaterThan(0.12);
  await button("Пауза").click();
  const getFile = async (name: string) => {
    await button("Файлы").click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button(name).click(),
    ]);
    return readFile(await download.path(), "utf8");
  };
  const stateText = await getFile("Файл состояния");
  const state = JSON.parse(stateText);
  await expect(clock).toHaveText(
    "t = " + state.time.toLocaleString("ru-RU", { maximumFractionDigits: 3 }),
  );
  const csv = (await getFile("Скачать плотность CSV")).trim().split(/\r?\n/);
  expect(csv).toHaveLength(32769);
  expect(csv[0]).toContain("k [L^-1]");
  let worst = 0,
    left = 0,
    right = 0,
    norm = 0,
    peak = 0;
  for (let i = 0; i < 32768; i++) {
    const [x, y, rho, V, t] = csv[i + 1].split(",").map(Number);
    worst = Math.max(
      worst,
      Math.abs(x + 6 - (12 * (i % 256)) / 256),
      Math.abs(y + 4 - (8 * Math.floor(i / 256)) / 128),
      Math.abs(t - state.time),
      Math.abs(V - state.potential[i]),
      Math.abs(rho - state.re[i] ** 2 - state.im[i] ** 2),
    );
    const dp = (rho * 12 * 8) / 32768;
    peak = Math.max(peak, rho);
    norm += dp;
    if (x < -0.2) left += dp;
    if (x > 0.2) right += dp;
  }
  expect(worst).toBeLessThan(1e-6);
  for (const [i, v] of [norm, peak, left, right].entries()) {
    const reading = Number(
      (await readouts.nth(i).innerText()).replace(",", "."),
    );
    expect(Math.abs(reading - v)).toBeLessThan(0.00051);
  }
  await page
    .locator(".surface-views")
    .screenshot({ path: info.outputPath("density.png") });
  // Draw above the centre on the plan. A saved state must place the same
  // new positive-y obstacle in its coordinate grid and reset the clock.
  await button("Свободное движение").click();
  await expect(clock).toHaveText("t = 0");
  const top = views.last();
  const rect = await top.boundingBox();
  const unit = Math.min(
    rect!.width / (12 + 12 / 256),
    rect!.height / (8 + 8 / 128),
  );
  await top.click({
    position: { x: rect!.width / 2 + unit, y: rect!.height / 2 - 2 * unit },
  });
  const painted = JSON.parse(await getFile("Файл состояния"));
  expect(painted.potential[96 * 256 + 149]).toBe(600);
  expect(painted.potential[32 * 256 + 149]).toBe(0);
  await page.locator(".quantum-lab input[type=file]").setInputFiles({
    name: "wave2d-state.json",
    mimeType: "application/json",
    buffer: Buffer.from(stateText),
  });
  await expect(clock).toHaveText(
    "t = " + state.time.toLocaleString("ru-RU", { maximumFractionDigits: 3 }),
  );
  expect(
    (await getFile("Скачать плотность CSV")).trim().split(/\r?\n/),
  ).toEqual(csv);
  expect(errors).toEqual([]);
});
