import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import katex from "katex";
import {
  workshops,
  workshopDefaults,
  workshopParameters,
  inductionAt,
  rlAt,
  oscillatorAt,
  coherenceAt,
  polarizerAt,
  superpositionAt,
  selectorAt,
} from "../src/platform/workshops";
import { PhysicsDrawing } from "../src/platform/PhysicsDrawing";
import { sectionVisuals } from "../src/platform/LessonFigure";
import { teachingSteps } from "../src/platform/teaching";
import { course } from "../src/platform/course";
import { workshopCsv } from "../src/platform/workshopData";
const close = (a: number, b: number, epsilon = 1e-7) =>
  assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`);
test("moving loop obeys Faraday law, changes EMF sign on exit and has no EMF inside", () => {
  for (const x of [-0.5, 0.5, 1.5])
    for (const v of [-0.5, 0.5]) {
      const h = 1e-6,
        b = 0.5;
      const derivative =
        (inductionAt(x + v * h, v, b).flux -
          inductionAt(x - v * h, v, b).flux) /
        (2 * h);
      close(inductionAt(x, v, b).emf, -derivative);
    }
  close(inductionAt(-0.5, 0.5, 0.5).emf, -1.25);
  close(inductionAt(0.5, 0.5, 0.5).emf, 0);
  close(inductionAt(1.5, 0.5, 0.5).emf, 1.25);
});
test("RL switching keeps current continuous and dissipated energy matches stored field energy", () => {
  const initial = rlAt(0, true, 20, 1, 0.05).current;
  close(rlAt(initial, false, 20, 1, 0).current, initial);
  close(rlAt(0, true, 20, 1, 10).current, 0.25);
  let heat = 0;
  const dt = 0.0001;
  for (let t = 0; t < 1; t += dt)
    heat += rlAt(initial, false, 20, 1, t + dt / 2).power * dt;
  close(heat, 0.5 * initial * initial, 1e-7);
});
test("driven spring starts from rest and satisfies equation and energy balance", () => {
  for (const r of [0.3, 1, 2])
    for (const z of [0.05, 0.3, 0.8]) {
      const start = oscillatorAt(r, z, 0);
      close(start.x, 0);
      close(start.v, 0);
      for (const t of [0.1, 1, 5, 15]) {
        const h = 1e-5,
          s = oscillatorAt(r, z, t),
          plus = oscillatorAt(r, z, t + h),
          minus = oscillatorAt(r, z, t - h);
        close((plus.x - minus.x) / (2 * h), s.v, 1e-6);
        close(
          (plus.v - minus.v) / (2 * h) + 4 * z * s.v + 4 * s.x,
          s.force,
          1e-6,
        );
        close(
          (plus.energy - minus.energy) / (2 * h),
          s.force * s.v - 4 * z * s.v * s.v,
          1e-6,
        );
      }
    }
  close(oscillatorAt(1, 0.1, 1).phase, Math.PI / 2);
  close(oscillatorAt(1, 0.1, 1).amplitude, 0.5);
});
test("loss of coherence removes contrast without removing mean intensity", () => {
  const period = coherenceAt(0, 550, 0.3, 1).period;
  for (const gamma of [0, 0.4, 1]) {
    close(coherenceAt(0, 550, 0.3, gamma).intensity, (1 + gamma) / 2);
    close(coherenceAt(period / 2, 550, 0.3, gamma).intensity, (1 - gamma) / 2);
    let sum = 0;
    for (let i = 0; i < 1000; i++)
      sum += coherenceAt(
        (period * (i + 0.5)) / 1000,
        550,
        0.3,
        gamma,
      ).intensity;
    close(sum / 1000, 0.5);
  }
});
test("a third ideal polarizer restores one eighth of an unpolarized input", () => {
  close(polarizerAt(45, 90, false).intensity, 0);
  close(polarizerAt(45, 90, true).intensity, 1 / 8);
  close(polarizerAt(0, 0, true).intensity, 0.5);
  for (const degrees of [30, 60]) {
    close(polarizerAt(degrees, 90, true).intensity, 3 / 32);
  }
  for (let a = 0; a <= 180; a += 1) {
    const expected = Math.sin((2 * a * Math.PI) / 180) ** 2 / 8;
    close(polarizerAt(a, 90, true).intensity, expected);
  }
});
test("box superpositions remain normalized and reproduce their mean position and stationary limits", () => {
  for (const p of [0, 0.2, 0.5, 1])
    for (const time of [0, 0.1, 0.3]) {
      let norm = 0,
        mean = 0;
      for (let i = 0; i < 2000; i++) {
        const x = (i + 0.5) / 2000,
          r = superpositionAt(x, p, 37, time).density;
        assert.ok(r > -1e-12);
        norm += r / 2000;
        mean += (x * r) / 2000;
      }
      close(norm, 1);
      close(mean, superpositionAt(0, p, 37, time).mean, 1e-7);
    }
  for (const p of [0, 1])
    close(
      superpositionAt(0.3, p, 0, 0).density,
      superpositionAt(0.3, p, 130, 1).density,
    );
});
test("velocity selector preserves initial velocity for both charges and pure magnetic energy", () => {
  for (const q of [-1, 1])
    for (const t of [0, 0.3, 1, 4]) {
      const straight = selectorAt(t, 1, 1, 1, q);
      close(straight.x, t);
      close(straight.y, 0);
      const magnetic = selectorAt(t, 0, 1, 1.3, q);
      close(Math.hypot(magnetic.vx, magnetic.vy), 1.3);
      const h = 1e-5,
        s = selectorAt(t, 0.8, 1, 1.3, q),
        a = selectorAt(t + h, 0.8, 1, 1.3, q),
        b = selectorAt(t - h, 0.8, 1, 1.3, q);
      close((a.vx - b.vx) / (2 * h), q * s.vy);
      close((a.vy - b.vy) / (2 * h), q * (0.8 - s.vx));
    }
  close(selectorAt(2, 1, 0, 1, -1).y, -2);
});
test("every explanation has a visible illustration; no isolated formula slides remain", () => {
  for (const lesson of course) {
    assert.equal(sectionVisuals[lesson.id].length, lesson.sections.length);
    for (const step of teachingSteps[lesson.id])
      if (step.kind === "text") {
        assert.ok(step.text?.trim());
        assert.ok(step.visual, `${lesson.id}/${step.id}`);
      }
  }
});
test("all new installations render at parameter limits with valid equations and finite geometry", () => {
  for (const w of workshops) {
    katex.renderToString(w.formula, { strict: "error", throwOnError: true });
    const base = workshopDefaults(w);
    assert.deepEqual(workshopParameters(w, { bad: NaN }), base);
    for (const p of [
      base,
      ...w.controls.flatMap((c) => [
        { ...base, [c.key]: c.min },
        { ...base, [c.key]: c.max },
      ]),
    ]) {
      for (const time of [0, 1, 10]) {
        const html = renderToStaticMarkup(
          <PhysicsDrawing kind={w.id} p={p} t={time} label={w.title} />,
        );
        assert.ok(html.includes("<svg"));
        assert.ok(!/NaN|Infinity|undefined/.test(html), w.id);
      }
    }
  }
});

test("workshop CSV exports spatial and angular scans with physical units and a normalized quantum snapshot", () => {
  const data = (id: (typeof workshops)[number]["id"], inserted = true) => {
    const w = workshops.find((w) => w.id === id)!;
    const result = workshopCsv(id, workshopDefaults(w), {
      source: true,
      inserted,
      initial: 0,
      time: 1.5,
    });
    const lines = result.csv
      .replace(/^\ufeff/, "")
      .split("\n")
      .filter((l) => !l.startsWith("#"));
    assert.ok(!/NaN|Infinity|undefined/.test(result.csv));
    return {
      header: lines[0],
      rows: lines.slice(1).map((l) => l.split(",").map(Number)),
    };
  };
  const light = data("coherence");
  assert.equal(light.header, "screen_y_m,intensity_over_4Is");
  close(light.rows[0][0], -0.01);
  close(light.rows.at(-1)![0], 0.01);
  close(light.rows[500][1], 1);
  assert.ok(light.rows.some(([, v]) => v < 0.01));
  const polar = data("polarizers");
  close(polar.rows[90][1], 1 / 8);
  close(polar.rows[0][1], 0);
  const without = data("polarizers", false);
  assert.equal(without.header, "analyzer_angle_deg,intensity_over_I0");
  close(without.rows[180][1], 0);
  close(without.rows[0][1], 0.5);
  const quantum = data("superposition");
  assert.equal(quantum.header, "x_over_L,density_times_L");
  close(
    quantum.rows.reduce((sum, [, d]) => sum + d * 0.001, 0),
    1,
  );
  for (const id of ["induction", "rl", "resonance", "selector"] as const) {
    const timeline = data(id);
    assert.equal(timeline.rows.length, 201);
    close(timeline.rows.at(-1)![0], 10);
  }
});
