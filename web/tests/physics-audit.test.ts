import { test } from "node:test";
import assert from "node:assert/strict";
import {
  coherentState,
  defaults,
  experimentById,
  experiments,
  quantumDensity,
  readings,
  sampleExperiment,
  springState,
  type Parameters,
} from "../src/platform/models";

function close(actual: number, expected: number, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`);
}

test("every lab has a reference value in its displayed units", () => {
  // Choose nodes, extrema, known limits or an independently simplified geometry.
  const cases: Record<string, [number, Parameters, number]> = {
    attenuation: [Math.LN2 / 2, { alpha: 2 }, 0.5],
    blackbody: [0.579554391, { temperature: 5000 }, 1],
    compton: [180, { lambda: 1 }, 5.85262047],
    qubit: [90, { phase: 120 }, 0.25],
    bell: [120, { angle: 0 }, 0.25],
    morse: [0, { depth: 3 }, -3],
    fermi: [0, { temperature: 80 }, 0.5],
    intrinsic: [
      500,
      { gap: 1 },
      Math.exp(-1.602176634e-19 / (1000 * 1.380649e-23)),
    ],
    diode: [
      ((300 * 1.380649e-23) / 1.602176634e-19) * 1000 * Math.LN2,
      { saturation: 3 },
      3,
    ],
    "quantum-oscillator": [0, { state: 1 }, 0],
    "coherent-oscillator": [0, { time: 0.25 }, 1 / Math.sqrt(Math.PI)],
    "em-wave": [299792458 / 2e8, {}, -10],
    standing: [1, {}, 0.05],
    rlc: [Math.PI / 2, { resistance: 0 }, 0],
    solenoid: [
      0,
      { length: 8, radius: 3, current: 1, turns: 100 },
      0.4 * Math.PI,
    ],
    malus: [45, { degree: 0.6 }, 0.5],
    oscillator: [Math.PI / 2, { damping: 0 }, -1],
    resonance: [2, {}, 1.25],
    wave: [0.75, {}, 0],
    interference: [0, { phase: 180 }, 0],
    diffraction: [(180 / Math.PI) * Math.asin(0.55 / 50), { slits: 2 }, 0],
    film: [100, { index: 1.5, wavelength: 600 }, 1],
    rings: [Math.sqrt(0.275), {}, 1],
    magnetic: [2, { current: 4 }, 40],
    flux: [180, {}, -5],
    ampere: [30, {}, 0.5],
    induction: [0.25, { turns: 50, frequency: 1 }, Math.PI / 2],
    magnetization: [-1000, { susceptibility: -0.02 }, 20],
    box: [0.5, { state: 3 }, 2],
    tunnel: [3 + Math.PI ** 2 / 2, {}, 1],
    spectrum: [2, { charge: 2 }, -13.605693],
    gaussian: [1, { time: 1, sigma: 1 }, 1 / Math.sqrt(2.5 * Math.PI)],
  };
  assert.deepEqual(
    Object.keys(cases).sort(),
    experiments.map((e) => e.id).sort(),
  );
  for (const e of experiments) {
    const [x, overrides, expected] = cases[e.id];
    const y = e.value(x, { ...defaults(e), ...overrides });
    assert.ok(Math.abs(y - expected) < 1e-9, `${e.id}: ${y} ≠ ${expected}`);
  }
});

test("spring energy loss equals viscous power in all damping regimes", () => {
  const model = experimentById("oscillator")!;
  for (const damping of [0, 0.15, 1.99999, 2, 2.00001, 5]) {
    const p = { ...defaults(model), damping };
    const energy = (t: number) => {
      const s = springState(t, p);
      return s.kinetic + s.potential;
    };
    close(energy(0), 2);
    for (const t of [0.1, 0.7, 2, 10]) {
      const h = 1e-5;
      const s = springState(t, p);
      close(
        (model.value(t + h, p) - model.value(t - h, p)) / (2 * h),
        s.v,
        1e-7,
      );
      close(
        (energy(t + h) - energy(t - h)) / (2 * h),
        -2 * p.mass * damping * s.v ** 2,
        1e-7,
      );
    }
    const period = readings(model, p).find(([name]) => name === "Период T");
    if (damping < 2)
      close(period![1], (2 * Math.PI) / Math.sqrt(4 - damping ** 2));
    else assert.equal(period, undefined);
  }
});

test("all nine oscillator eigenstates have correct parity, energy spacing and variance", () => {
  const e = experimentById("quantum-oscillator")!;
  for (const omega of [0.5, 1, 3]) {
    for (let state = 0; state <= 8; state++) {
      const p = { omega, state };
      const [[, energy], [, turning]] = readings(e, p);
      close(energy, omega * (state + 0.5));
      close(0.5 * omega ** 2 * turning ** 2, energy);
      close(e.value(0.4, p), e.value(-0.4, p));
      if (state % 2) close(e.value(0, p), 0);
      assert.ok(e.value(turning + 0.2, p) > 0);
      const points = sampleExperiment(e, p);
      const dx = points[1][0] - points[0][0];
      close(
        points.reduce((sum, [, y]) => sum + y * dx, 0),
        1,
        1e-7,
      );
      close(
        points.reduce((sum, [x, y]) => sum + x * x * y * dx, 0),
        energy / omega ** 2,
        1e-6,
      );
    }
  }
});

test("coherent packet conserves norm, variance and energy around its classical centre", () => {
  const e = experimentById("coherent-oscillator")!;
  for (const omega of [0.5, 1, 3])
    for (const amplitude of [0, 2, 4])
      for (const time of [0, 0.125, 0.25, 0.5, 0.75, 1]) {
        const p = { omega, amplitude, time };
        const s = coherentState(p);
        if (!amplitude || time === 0.25 || time === 0.75) assert.equal(s.x, 0);
        if (!amplitude || time % 0.5 === 0) assert.equal(s.momentum, 0);
        const points = sampleExperiment(e, p);
        const dx = points[1][0] - points[0][0];
        close(
          points.reduce((sum, [, y]) => sum + y * dx, 0),
          1,
          2e-8,
        );
        close(
          points.reduce((sum, [x, y]) => sum + x * y * dx, 0),
          s.x,
          2e-8,
        );
        close(
          points.reduce((sum, [x, y]) => sum + (x - s.x) ** 2 * y * dx, 0),
          1 / (2 * omega),
          1e-7,
        );
        close(s.energy, (s.momentum ** 2 + (omega * s.x) ** 2 + omega) / 2);
        if (amplitude === 0) close(e.value(1, p), quantumDensity(1, 0, omega));
      }
});

test("Planck peaks move with temperature while total emittance follows the fourth power", () => {
  const black = experimentById("blackbody")!;
  for (const temperature of [1500, 3000, 5800, 7500]) {
    const p = { temperature };
    const peak = readings(black, p)[0][1];
    close(peak * temperature, 2897.772, 1e-3);
    close(black.value(peak, p), 1);
    for (const scale of [0.98, 1.02])
      assert.ok(black.value(peak * scale, p) < 1);
    if (temperature <= 3000)
      close(
        readings(black, { temperature: 2 * temperature })[1][1],
        16 * readings(black, p)[1][1],
      );
  }
});
test("projective probabilities respect the Born rule, limits and symmetry", () => {
  for (const phase of [0, 30, 90, 120, 180, 270, 360])
    for (const theta of [0, 30, 60, 90, 120, 180]) {
      const phi = (phase * Math.PI) / 180,
        t = (theta * Math.PI) / 360;
      const amplitude =
        ((Math.cos(t) + Math.cos(phi) * Math.sin(t)) ** 2 +
          (Math.sin(phi) * Math.sin(t)) ** 2) /
        2;
      close(experimentById("qubit")!.value(theta, { phase }), amplitude);
      const bell = experimentById("bell")!;
      close(
        bell.value(phase, { angle: theta }),
        bell.value(theta, { angle: phase }),
      );
      close(bell.value(phase, { angle: phase }), 1);
      close(bell.value(phase, { angle: (phase + 180) % 360 }), 0);
    }
});
test("carrier populations and diode characteristics have the physical temperature and sign dependence", () => {
  const n = experimentById("intrinsic")!,
    f = experimentById("fermi")!,
    i = experimentById("diode")!;
  assert.ok(n.value(450, { gap: 1.12 }) > n.value(300, { gap: 1.12 }));
  assert.ok(n.value(300, { gap: 1.12 }) < n.value(300, { gap: 0.7 }));
  for (const t of [10, 100, 300, 900]) {
    close(
      f.value(-0.02, { temperature: t }) + f.value(0.02, { temperature: t }),
      1,
    );
    assert.ok(f.value(-0.02, { temperature: t }) > 0.5);
  }
  close(i.value(0, { saturation: 1 }), 0);
  assert.ok(
    i.value(-150, { saturation: 1 }) < -0.99 &&
      i.value(-150, { saturation: 1 }) > -1,
  );
  assert.ok(i.value(100, { saturation: 1 }) > 45);
});
