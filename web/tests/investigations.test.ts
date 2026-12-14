import { test } from "node:test";
import assert from "node:assert/strict";
import { investigations } from "../src/platform/investigations";
import { workshops, workshopDefaults } from "../src/platform/workshops";
import { workshopReading } from "../src/platform/workshopData";

test("every classroom investigation can be measured using its installation controls", () => {
  for (const workshop of workshops) {
    for (const task of investigations[workshop.id]) {
      for (const [key, value] of Object.entries(task.fixed).concat(
        task.targets.map((value) => [task.knob, value]),
      )) {
        const control = workshop.controls.find((c) => c.key === key)!;
        assert.ok(
          control && typeof value === "number",
          `${task.id}: missing control ${key}`,
        );
        assert.ok(value >= control.min && value <= control.max, task.id);
        const ticks = (value - control.min) / control.step;
        assert.ok(Math.abs(ticks - Math.round(ticks)) < 1e-8, task.id);
      }
      const results = task.targets.map((value) => {
        const parameters = {
          ...workshopDefaults(workshop),
          ...task.fixed,
          [task.knob]: value,
        };
        return workshopReading(workshop.id, parameters, task.time).find(
          ([label]) => label === task.reading,
        )?.[1];
      });
      assert.ok(results.every(Number.isFinite), task.id);
      assert.ok(task.options[task.correct], task.id);
    }
  }
});

test("actual displayed measurements support the conclusions in the nine classroom questions", () => {
  const expected: Record<string, [number, number]> = {
    "measure-filter": [0, 0.125],
    "measure-symmetry": [0.09375, 0.09375],
    "measure-spacing": [5.5, 2.75],
    "measure-contrast": [1, 0.5],
    "measure-emf": [-0.75, -1.5],
    "measure-current": [0.25 * (1 - Math.exp(-2)), 0.25 * (1 - Math.exp(-1))],
    "measure-resonance": [0.5, 0.25],
    "measure-phase": [
      0.5 - 16 / (9 * Math.PI ** 2),
      0.5 + 16 / (9 * Math.PI ** 2),
    ],
    "measure-selector": [(1 - Math.cos(1)) * 2, 0],
  };
  for (const workshop of workshops) {
    for (const task of investigations[workshop.id]) {
      for (const [i, value] of task.targets.entries()) {
        const parameters = {
          ...workshopDefaults(workshop),
          ...task.fixed,
          [task.knob]: value,
        };
        const reading = workshopReading(
          workshop.id,
          parameters,
          task.time,
        ).find(([label]) => label === task.reading)!;
        assert.ok(
          Math.abs(reading[1] - expected[task.id][i]) < 1e-8,
          `${task.id}: ${reading[1]}`,
        );
      }
    }
  }
});
