import { test } from "node:test";
import assert from "node:assert/strict";
import {
  experiments,
  defaults,
  sanitizeParameters,
  sampleExperiment,
  experimentById,
  oscillator,
  transmission,
  quantumDensity,
  readings,
} from "../src/platform/models.ts";
import {
  course,
  controlExamples,
  relatedExperiments,
  searchCourse,
} from "../src/platform/course.ts";
import {
  makeRun,
  parseRun,
  csv,
  loadRuns,
  saveRuns,
} from "../src/platform/storage.ts";
import { DoubleSlit, config } from "../src/physics/doubleSlit.ts";
import {
  initialWave,
  parseWave,
  wavePotential,
  waveCSV,
  type WaveRun,
} from "../src/platform/quantumFiles.ts";
const near = (a: number, b: number, tol = 1e-9) =>
  assert.ok(Math.abs(a - b) < tol, `${a} differs from ${b}`);
const integral = (values: [number, number][]) =>
  values
    .slice(1)
    .reduce(
      (s, p, i) => s + ((p[0] - values[i][0]) * (p[1] + values[i][1])) / 2,
      0,
    );
test("all models remain finite across control extremes and presets", () => {
  for (const e of experiments) {
    const cases = [
      defaults(e),
      ...e.controls.flatMap((c) => [
        { ...defaults(e), [c.key]: c.min },
        { ...defaults(e), [c.key]: c.max },
      ]),
      ...e.presets.map((p) => ({ ...defaults(e), ...p.values })),
    ];
    for (const p of cases) {
      sanitizeParameters(e, p);
      const data = sampleExperiment(e, p);
      assert.ok(
        data.every((v) => v.every(Number.isFinite)),
        e.id,
      );
      assert.ok(data.length >= 8);
    }
  }
});
test("magnetism and optics control examples preserve units and angular conventions", () => {
  const v = (id: string, x: number, p: Record<string, number>) =>
    experimentById(id)!.value(x, p);
  near(v("magnetic", 5, { current: 5 }), 20);
  near(v("flux", 0, { field: 0.5, area: 100 }), 5);
  near(v("flux", 90, { field: 0.5, area: 100 }), 0);
  near(v("ampere", 90, { field: 0.5, current: 5, length: 0.4 }), 1);
  near(v("malus", 60, { degree: 1 }), 0.25);
  near(v("malus", 80, { degree: 0 }), 0.5);
  near(v("rings", Math.sqrt(0.55), { radius: 1, wavelength: 550 }), 0);
  near(
    v("interference", 5.5, {
      wavelength: 550,
      separation: 0.2,
      distance: 2,
      phase: 0,
    }),
    1,
  );
  near(
    v("diffraction", (Math.asin(0.55 / 8) * 180) / Math.PI, {
      wavelength: 550,
      width: 8,
      spacing: 25,
      slits: 1,
    }),
    0,
  );
});
test("oscillators respect both initial conditions and differential equation in all regimes", () => {
  for (const damping of [0, 0.2, 2, 3]) {
    const p = { mass: 1, stiffness: 4, amplitude: 1, damping },
      dt = 1e-4;
    near(oscillator(0, p), 1);
    near((oscillator(dt, p) - oscillator(-dt, p)) / (2 * dt), 0, 1e-6);
    const t = 0.4,
      x = oscillator(t, p),
      v = (oscillator(t + dt, p) - oscillator(t - dt, p)) / (2 * dt),
      acc = (oscillator(t + dt, p) - 2 * x + oscillator(t - dt, p)) / (dt * dt);
    near(acc + 2 * damping * v + 4 * x, 0, 1e-5);
  }
  const e = experimentById("rlc")!,
    p = { ...defaults(e), resistance: 0 };
  near(e.value(2 * Math.PI, p), 5, 1e-8);
});
test("quantum densities normalize and harmonic oscillator has the correct variance", () => {
  for (const n of [0, 1, 4, 8])
    for (const omega of [0.5, 1, 3]) {
      const dx = 0.005,
        points: [number, number][] = Array.from({ length: 6001 }, (_, i) => {
          const x = -15 + i * dx;
          return [x, quantumDensity(x, n, omega)];
        });
      near(integral(points), 1, 1e-8);
      near(
        integral(points.map(([x, y]) => [x, x * x * y])),
        (n + 0.5) / omega,
        1e-7,
      );
    }
  const e = experimentById("box")!;
  near(integral(sampleExperiment(e, { width: 1.7, state: 8 })), 1, 1e-10);
  near(readings(e, { width: 1, state: 1 })[0][1], 0.37603, 1e-6);
});
test("tunneling is continuous at the barrier top, bounded, and resonant above it", () => {
  near(transmission(3, 3, 1), 0.4);
  near(transmission(3 - 1e-6, 3, 1), 0.4, 1e-6);
  near(transmission(3 + 1e-6, 3, 1), 0.4, 1e-6);
  near(transmission(3 + Math.PI ** 2 / 2, 3, 1), 1);
  for (let e = 0.01; e < 10; e += 0.03) {
    const t = transmission(e, 3, 1);
    assert.ok(t >= 0 && t <= 1);
  }
});
test("extreme narrow optical fringes receive at least twenty intervals per period", () => {
  const e = experimentById("interference")!,
    p = { ...defaults(e), wavelength: 380, distance: 0.5, separation: 0.8 },
    data = sampleExperiment(e, p),
    period = (p.wavelength * 0.001 * p.distance) / p.separation;
  assert.ok(period / (data[1][0] - data[0][0]) >= 20);
  const g = experimentById("diffraction")!,
    gp = { wavelength: 380, spacing: 60, width: 2, slits: 12 },
    d = sampleExperiment(g, gp),
    firstZero = (Math.asin(0.38 / (12 * 60)) * 180) / Math.PI;
  assert.ok(firstZero / (d[1][0] - d[0][0]) >= 20);
});
test("experiment files reproduce parameters and curves while rejecting invalid values", () => {
  const e = experimentById("oscillator")!,
    run = makeRun(e.id, { ...defaults(e), damping: 3 }),
    copy = parseRun(JSON.stringify(run));
  assert.deepEqual(copy.parameters, run.parameters);
  assert.deepEqual(copy.data, run.data);
  assert.throws(() =>
    parseRun(
      JSON.stringify({ ...run, parameters: { ...run.parameters, mass: 0 } }),
    ),
  );
  assert.throws(() =>
    parseRun(JSON.stringify({ ...run, parameters: undefined })),
  );
  assert.throws(() => parseRun("{oops"));
  const tampered = parseRun(JSON.stringify({ ...run, data: [[1, 999]] }));
  assert.deepEqual(tampered.data, run.data);
  const rows = csv(run).trim().split("\r\n");
  assert.equal(rows.length, run.data.length + 1);
  assert.ok(rows[0].includes("Время (с)"));
  for (const row of rows.slice(1)) {
    const cols = row.split(",").map(Number);
    assert.equal(cols.length, 2 + e.controls.length);
    assert.ok(cols.every(Number.isFinite));
  }
});
test("course covers sixteen lessons with valid models, control examples and normalized search", () => {
  assert.deepEqual(
    course.map((l) => l.id),
    Array.from({ length: 16 }, (_, i) => i + 1),
  );
  for (const l of course) {
    assert.ok(experimentById(l.experiment));
    assert.ok(
      l.sections.length >= 3 &&
        l.question &&
        l.answer &&
        l.exercise &&
        l.source,
    );
    assert.ok(controlExamples[l.id]);
    for (const id of relatedExperiments[l.id]) assert.ok(experimentById(id));
  }
  assert.ok(searchCourse("ШРЕДИНГЕРА").some((r) => r.lesson.id === 14));
  assert.ok(searchCourse("осциллятор").some((r) => r.lesson.id === 15));
  assert.equal(searchCourse("несуществующийтермин").length, 0);
});
test("storage survives bad JSON and reports quota failures without dropping previous runs", () => {
  const map = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => map.get(key),
      setItem: (key: string, value: string) => map.set(key, value),
    },
  });
  const e = experimentById("malus")!,
    run = makeRun(e.id, defaults(e));
  saveRuns([run]);
  assert.equal(loadRuns()[0].id, run.id);
  map.set("wave2d.experiments.v1", "{");
  assert.deepEqual(loadRuns(), []);
  Object.assign(globalThis, {
    localStorage: {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    },
  });
  assert.throws(() => saveRuns([run]), /Браузер/);
});
test("2D checkpoint resumes exactly and validates state; density CSV integrates to norm", () => {
  const potential = wavePotential("barrier", 60),
    sim = new DoubleSlit({ potential, packet: initialWave, absorb: false });
  sim.step(12);
  const run: WaveRun = {
    version: 1,
    kind: "wave2d",
    id: "test",
    title: "Проверка",
    createdAt: new Date().toISOString(),
    settings: { ...initialWave, absorb: false },
    potential: Array.from(potential),
    re: Array.from(sim.re),
    im: Array.from(sim.im),
    time: sim.time,
  };
  const restored = parseWave(JSON.stringify(run)),
    resumed = new DoubleSlit({
      potential: Float32Array.from(restored.potential),
      packet: restored.settings,
      absorb: false,
    });
  resumed.re.set(restored.re);
  resumed.im.set(restored.im);
  resumed.time = restored.time;
  sim.step(12);
  resumed.step(12);
  assert.deepEqual(resumed.re, sim.re);
  assert.deepEqual(resumed.im, sim.im);
  near(resumed.norm(), 1, 1e-10);
  assert.throws(() =>
    parseWave(JSON.stringify({ ...run, re: run.re.slice(1) })),
  );
  assert.throws(() => parseWave(JSON.stringify({ ...run, time: -1 })));
  assert.throws(() =>
    parseWave(
      JSON.stringify({ ...run, settings: { ...initialWave, sigmaX: 0 } }),
    ),
  );
  const rows = waveCSV(sim.density(), potential, sim.time, run.settings)
    .trim()
    .split("\r\n");
  assert.equal(rows.length, config.nx * config.ny + 1);
  const norm =
    (((rows.slice(1).reduce((s, line) => s + Number(line.split(",")[2]), 0) *
      12) /
      config.nx) *
      8) /
    config.ny;
  near(norm, sim.norm(), 1e-7);
});
