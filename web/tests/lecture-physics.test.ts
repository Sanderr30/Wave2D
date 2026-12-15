import assert from "node:assert/strict";
import { test } from "node:test";
import { teachingSteps } from "../src/platform/teaching";
import { controlExamples } from "../src/platform/course";
import {
  experimentById,
  sanitizeParameters,
  readings,
} from "../src/platform/models";
import { investigations } from "../src/platform/investigations";
import { quizzes } from "../src/platform/quizData";
import { quizDeck } from "../src/platform/slides/templates";
import { projections } from "../src/atomic/physics";

test("worked examples and model limits refer to their own experiment and units", () => {
  // (abscissa, ordinate, units) from a separate calculation, including
  // cm -> m, cm² -> m², microtesla, milliweber and radians -> degrees.
  const checks: [string, number, number, string, string][] = [
    ["magnetic", 5, 20, "см", "мкТл"],
    ["flux", 90, 0, "°", "мВб"],
    ["ampere", 90, 1, "°", "Н"],
    ["induction", 0.5, 0.15 * Math.PI, "с", "В"],
    ["oscillator", Math.PI, 1, "с", "м"],
    ["resonance", 2, 1.25, "рад/с", "м"],
    ["em-wave", 2.99792458, 10, "м", "В/м"],
    ["standing", 2 / 3, 0, "м", "м"],
    ["interference", 0, 0, "мм", ""],
    ["rings", Math.sqrt(550e-9) * 1e3, 0, "мм", ""],
    [
      "diffraction",
      (Math.asin(550e-9 / 8e-6) * 180) / Math.PI,
      0,
      "°",
      "",
    ],
    ["malus", 60, 1 / 4, "°", ""],
    ["spectrum", 2, -13.60569312299 / 4, "", "эВ"],
    ["box", 0.5, 2, "нм", "нм⁻¹"],
    ["tunnel", 3, 1 / (1 + 3 / 2), "усл. ед.", ""],
  ];
  for (const [i, [id, x, y, xUnit, yUnit]] of checks.entries()) {
    const s = teachingSteps[i + 1].find((step) => step.id === "example-0");
    assert.ok(s?.kind === "text" && s.visual === "plot");
    const { experiment, parameters, at } = s.plot;
    assert.equal(experiment, id);
    const e = experimentById(id)!;
    assert.deepEqual(sanitizeParameters(e, parameters), parameters);
    assert.deepEqual([e.xUnit, e.yUnit], [xUnit, yUnit]);
    assert.ok(at !== undefined && Math.abs(at - x) < 1e-10, id);
    const [a, b] = e.domain(parameters);
    assert.ok(a <= at && at <= b, id);
    assert.ok(Math.abs(e.value(at, parameters) - y) < 1e-7, id);
  }
  for (const s of Object.values(teachingSteps)
    .flat()
    .filter((step) => step.id.includes("/limits-"))) {
    assert.ok(s.kind === "text" && s.visual === "plot");
    assert.equal(s.plot.experiment, s.id.split("/")[1]);
    assert.ok(experimentById(s.plot.experiment)!.assumption.includes(s.text!));
  }
});

test("values quoted on all sixteen example slides have the printed precision", () => {
  function printed(lesson: number, x: number, digits: number) {
    const value = x.toFixed(digits).replace(".", ",").replace("-", "−");
    assert.ok(
      controlExamples[lesson].includes(value),
      lesson + " missing " + value,
    );
  }
  function lab(lesson: number) {
    const step = teachingSteps[lesson].find((s) => s.id === "example-0");
    assert.ok(step?.kind === "text" && step.visual === "plot");
    const p = step.plot.parameters;
    const e = experimentById(step.plot.experiment)!;
    return {
      y: (x: number) => e.value(x, p),
      readings: readings(e, p).map(([, value]) => value),
    };
  }
  printed(1, lab(1).y(5), 0);
  printed(2, lab(2).y(0), 0);
  printed(2, lab(2).y(180), 0);
  printed(3, lab(3).y(90), 0);
  printed(4, lab(4).y(0.5), 3);
  assert.ok(
    Math.abs(lab(5).readings[2] - Math.PI) < 1e-12 &&
      controlExamples[5].includes("π с"),
  );
  printed(5, 2 * Math.PI * Math.sqrt(0.05 * 20e-6) * 1000, 3);
  printed(6, lab(6).readings[1], 3);
  printed(6, lab(6).y(2), 2);
  lab(7).readings.forEach((v, i) => printed(7, v, [3, 2, 4][i]));
  printed(8, lab(8).readings[0] / 3, 1);
  printed(8, lab(8).readings[0], 1);
  printed(9, lab(9).readings[0], 1);
  printed(10, Math.sqrt(0.55), 3);
  printed(11, (Math.asin(0.55 / 8) * 180) / Math.PI, 2);
  assert.ok(
    Math.abs(lab(12).y(60) - 0.25) < 1e-14 &&
      controlExamples[12].includes("четверть"),
  );
  printed(13, lab(13).y(1), 3);
  printed(13, lab(13).y(2), 3);
  printed(13, lab(13).y(2) - lab(13).y(1), 3);
  const en =
    6.62607015e-34 ** 2 / (8 * 9.1093837139e-31 * 1e-18 * 1.602176634e-19);
  printed(14, en, 3);
  printed(14, en / 4, 3);
  printed(15, lab(15).y(3), 1);
  const oscillator = experimentById("quantum-oscillator")!;
  for (const state of [0, 1])
    printed(15, readings(oscillator, { omega: 1, state })[0][1], 1);
  const orbitals = projections(0).length + projections(1).length;
  printed(16, orbitals, 0);
  assert.equal(orbitals * 2, 8);
  assert.ok(controlExamples[16].includes("восемь"));
});

test("Zeeman splitting and methane geometry use separate equations and figures", () => {
  const steps = teachingSteps[16];
  const a = steps.find((s) => s.id === "section-2-0"),
    b = steps.find((s) => s.id === "section-2-1");
  assert.ok(a?.kind === "text" && b?.kind === "text");
  assert.equal(a.visual, "zeeman");
  assert.equal(b.visual, "hybrid");
  assert.ok(a.formula?.includes("\\mu_B") && b.formula?.includes("\\cos"));
  assert.ok(!a.text?.includes("тетраэдр") && b.text?.includes("тетраэдр"));
});

test("reviewed answer keys remain attached to the correct option when slides are created", () => {
  const expected: Record<string, Record<string, string>> = {
    induction: {
      predict: "Нет, поток не меняется",
      reverse: "Изменит знак, сохранив модуль",
      value: "1,25 В",
      "measure-emf": "Модуль удваивается, знак прежний",
    },
    rl: {
      predict: "Ток постепенно затухает",
      time: "Увеличится вдвое",
      steady: "0,25 А",
      "measure-current": "В цепи с 0,5 Гн",
    },
    resonance: {
      predict: "Нет, потери ограничивают отклик",
      phase: "Отстаёт на четверть периода",
      loss: "Компенсирует потери на трение",
      "measure-resonance": "Уменьшится вдвое",
    },
    coherence: {
      predict: "Нет, останется сумма интенсивностей",
      spacing: "Уменьшится вдвое",
      visibility: "0,4",
      "measure-spacing": "Уменьшится вдвое",
      "measure-contrast": "Только видность",
    },
    polarizers: {
      predict: "Да, I / I₀ = 1/8",
      first: "I₀/2",
      aligned: "Ноль",
      "measure-filter": "0 и 0,125 I₀",
      "measure-symmetry": "Интенсивности равны",
    },
    superposition: {
      predict: "Нет, меняется только общая фаза",
      norm: "Единице во всё время",
      global: "Ничего",
      "measure-phase": "От левой половины к правой",
    },
    selector: {
      predict: "Нет, обе силы всё равно компенсируются",
      energy: "Остаётся постоянной",
      speed: "2",
      "measure-selector": "v = 2 м/с",
    },
    quantum: {
      surface: "Плотность вероятности |ψ(x,y)|²",
      barrier: "Да, из-за туннелирования",
      absorber: "Поглощающий слой удаляет выходящий пакет",
      width: "В пределе широкого барьера экспоненциально уменьшается",
    },
  };
  const actual: typeof expected = {};
  for (const quiz of quizzes) {
    const rows = (actual[quiz.id] = {} as Record<string, string>);
    for (const slide of quizDeck(quiz).slides) {
      assert.ok(slide.options && slide.correct !== undefined);
      assert.equal(new Set(slide.options).size, slide.options.length);
      rows[slide.id] = slide.options[slide.correct];
    }
  }
  for (const [id, tasks] of Object.entries(investigations))
    for (const task of tasks) {
      assert.equal(new Set(task.options).size, task.options.length);
      actual[id][task.id] = task.options[task.correct];
    }
  assert.deepEqual(actual, expected);
});
