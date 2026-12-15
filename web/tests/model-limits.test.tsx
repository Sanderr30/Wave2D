import React from "react";
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import {
  experiments,
  defaults,
  experimentById,
  sampleExperiment,
  readings,
  sanitizeParameters,
  transmission,
  type Control,
  type Parameters,
} from "../src/platform/models";
import { peakProfile } from "../src/platform/Plot";
import { PhysicsDrawing } from "../src/platform/PhysicsDrawing";
import { polarizerAt, rlAt, superpositionAt } from "../src/platform/workshops";
import { workshopReading } from "../src/platform/workshopData";

function near(actual: number, reference: number, tolerance = 1e-10) {
  assert.ok(
    Math.abs(actual - reference) < tolerance,
    actual + " ≠ " + reference,
  );
}
const model = (id: string) => experimentById(id)!;

// Include all corners, every tick on each slider, and reproducible interior
// combinations. Construct values the way a range input exposes decimal steps.
function* controlSettings() {
  let seed = 20261215;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const ticks = (c: Control) => Math.round((c.max - c.min) / c.step);
  const at = (c: Control, i: number) =>
    Number((c.min + i * c.step).toFixed(10));
  for (const e of experiments) {
    for (let mask = 0; mask < 2 ** e.controls.length; mask++)
      yield [
        e,
        Object.fromEntries(
          e.controls.map((c, i) => [c.key, (mask >> i) & 1 ? c.max : c.min]),
        ),
      ] as const;
    for (const c of e.controls)
      for (let i = 0; i <= ticks(c); i++)
        yield [e, { ...defaults(e), [c.key]: at(c, i) }] as const;
    for (let run = 0; run < 100; run++)
      yield [
        e,
        Object.fromEntries(
          e.controls.map((c) => [
            c.key,
            at(c, Math.round(random() * ticks(c))),
          ]),
        ),
      ] as const;
  }
}

test("control sweeps give finite, ordered curves with physical bounds and normalizations", () => {
  const probabilities = new Set([
    "qubit",
    "bell",
    "tunnel",
    "malus",
    "interference",
    "rings",
    "film",
    "diffraction",
    "blackbody",
    "fermi",
    "intrinsic",
    "attenuation",
  ]);
  const positive = new Set([
    "quantum-oscillator",
    "coherent-oscillator",
    "box",
    "gaussian",
    "ampere",
    "resonance",
    "magnetic",
    "solenoid",
    "compton",
  ]);
  for (const [e, settings] of controlSettings()) {
    try {
      const p = sanitizeParameters(e, settings);
      const data = sampleExperiment(e, p);
      const [a, b] = e.domain(p);
      near(data[0][0], a);
      near(data.at(-1)![0], b);
      assert.ok(
        data.every(
          ([x, y], i) =>
            Number.isFinite(x + y) && (i === 0 || x > data[i - 1][0]),
        ),
        e.id,
      );
      assert.ok(
        readings(e, p).every(([name, v]) => name && Number.isFinite(v)),
        e.id,
      );
      if (probabilities.has(e.id))
        assert.ok(
          data.every(([, y]) => y >= 0 && y <= 1 + 1e-12),
          e.id,
        );
      if (positive.has(e.id))
        assert.ok(
          data.every(([, y]) => y >= 0),
          e.id,
        );
      if (e.id === "spectrum")
        assert.ok(data.every(([n, E]) => Number.isInteger(n) && E < 0));
      if (e.id === "diffraction" || e.id === "interference")
        near(data[(data.length - 1) / 2][0], 0);
      if (e.id === "diffraction") near(data[(data.length - 1) / 2][1], 1);
      if (e.id === "standing") {
        near(data[0][1], 0);
        near(data.at(-1)![1], 0);
      }
      if (["wave", "em-wave", "oscillator"].includes(e.id))
        assert.ok(data.every(([, y]) => Math.abs(y) <= p.amplitude + 1e-12));
      if (
        [
          "coherent-oscillator",
          "quantum-oscillator",
          "box",
          "gaussian",
        ].includes(e.id)
      ) {
        let area = 0;
        for (let i = 1; i < data.length; i++) {
          const [x0, y0] = data[i - 1],
            [x, y] = data[i];
          area += ((x - x0) * (y0 + y)) / 2;
        }
        // A fast or broad free packet can lie partly outside the fixed frame.
        if (e.id === "gaussian") assert.ok(area > 0 && area <= 1 + 1e-12);
        else near(area, 1, 1e-7);
      }
    } catch (cause) {
      throw new Error(e.id + " " + JSON.stringify(settings), { cause });
    }
  }
});

test("optical curves agree with a coherent sum of amplitudes, including removable singularities and missing orders", () => {
  const grating = model("diffraction");
  for (const slits of [1, 2, 7, 12])
    for (const wavelength of [380, 550, 750]) {
      const p = { slits, wavelength, spacing: 60, width: 20 };
      for (const order of [
        0,
        0.5,
        1 / slits,
        1 - 1e-10,
        1,
        1 + 1e-10,
        1.71,
        2,
        3,
        7.3,
      ]) {
        const angle = (Math.asin((order * wavelength) / 60000) * 180) / Math.PI;
        let real = 0,
          im = 0;
        for (let j = 0; j < slits; j++) {
          real += Math.cos(2 * Math.PI * order * j);
          im += Math.sin(2 * Math.PI * order * j);
        }
        const u = (Math.PI * order) / 3;
        const perSlit = order ? Math.sin(u) / u : 1;
        near(
          grating.value(angle, p),
          (real ** 2 + im ** 2) * (perSlit / slits) ** 2,
        );
      }
      const bands = peakProfile(sampleExperiment(grating, p));
      near(bands[250], 1);
      for (let i = 0; i < 250; i++) near(bands[i], bands[500 - i], 1e-11);
    }
});

test("exact nodes display zero without destroying real weak intensities", () => {
  const v = (id: string, x: number, overrides: Parameters = {}) =>
    model(id).value(x, { ...defaults(model(id)), ...overrides });
  for (const node of [
    v("malus", 90),
    v("flux", 90),
    v("ampere", 180),
    v("standing", 1, { mode: 2 }),
    v("box", 0.3, { width: 0.9, state: 3 }),
    v("bell", 225),
    v("induction", 1),
    v("film", 200, { wavelength: 600 }),
    v("rings", Math.sqrt(0.55)),
    v("interference", 0, { phase: 180 }),
  ])
    assert.equal(node, 0);
  const carrier = v("intrinsic", 250, { gap: 1.8 });
  assert.ok(carrier > 0 && carrier < 1e-17);
  assert.ok(v("malus", 90 - 1e-7) > 0);
});

test("RLC voltage satisfies Kirchhoff's equation across all regimes, including SI conversions", () => {
  const e = model("rlc");
  for (const p of [
    { inductance: 10, capacitance: 10, resistance: 0, voltage: 12 },
    { inductance: 50, capacitance: 20, resistance: 100, voltage: 5 },
    { inductance: 10, capacitance: 100, resistance: 200, voltage: 3 },
  ]) {
    const u = (t: number) => e.value(t * 1000, p);
    near(u(0), p.voltage);
    const C = p.capacitance * 1e-6,
      L = p.inductance * 1e-3;
    near(readings(e, p)[1][1] ** 2 * C, 4 * L);
    const h = 1e-7;
    for (const t of [0.00003, 0.0002, 0.001, 0.004]) {
      const current = (C * (u(t + h) - u(t - h))) / (2 * h);
      const rate = (C * (u(t + h) + u(t - h) - 2 * u(t))) / h ** 2;
      near(L * rate + p.resistance * current + u(t), 0, 1e-5);
    }
  }
});

test("the displacement peak moves below ω₀ or to zero under strong damping", () => {
  const e = model("resonance");
  for (const damping of [0.1, 0.8, Math.SQRT2, 2]) {
    const p = { ...defaults(e), damping };
    const w = readings(e, p)[1][1];
    assert.ok(
      sampleExperiment(e, p).every(([, y]) => y <= e.value(w, p) + 1e-12),
    );
    if (damping >= Math.SQRT2) near(w, 0);
    else assert.ok(w > 0 && w < 2);
  }
});

test("magnetic field matches numerical integration of circular turns and Faraday sign agrees with changing flux", () => {
  const coil = model("solenoid"),
    p = { ...defaults(coil), current: 3, length: 20, radius: 5 };
  for (const x of [-25, -10, 0, 9, 10, 20]) {
    let field = 0;
    for (let i = 0; i < 8000; i++) {
      const z = 0.01 * x - 0.2 * ((i + 0.5) / 8000 - 0.5);
      field +=
        (2 * Math.PI * 1e-7 * p.current * 0.05 ** 2) /
        (z * z + 0.05 ** 2) ** 1.5;
    }
    near(coil.value(x, p), ((field * p.turns) / 8000) * 1000, 1e-7);
  }
  const e = model("induction"),
    q = { ...defaults(e), frequency: 1.7, area: 60, turns: 99 };
  const psi = (t: number) =>
    ((q.turns * q.area) / 1e4) *
    q.field *
    Math.cos(2 * Math.PI * q.frequency * t);
  for (const t of [0.02, 0.4, 0.7])
    near(e.value(t, q), -(psi(t + 1e-6) - psi(t - 1e-6)) / 2e-6, 1e-9);
});

test("E=V₀ is a smooth limit, not a numerically flat interval", () => {
  const top = transmission(3, 3, 1);
  near(top, 0.4);
  assert.ok(transmission(3 - 1e-9, 3, 1) < top);
  assert.ok(transmission(3 + 1e-9, 3, 1) > top);
  for (const n of [1, 2, 3])
    near(transmission(2 + 0.5 * ((n * Math.PI) / 3) ** 2, 2, 3), 1);
});

test("projected field vanishes after crossed filters and the unpowered circuit never reverses its current", () => {
  const dark = polarizerAt(90, 45, true);
  assert.equal(dark.afterMiddle, 0);
  near(dark.exitField, 0);
  near(polarizerAt(45, 90, true).exitField, 0.5);
  assert.equal(
    workshopReading("polarizers", { middle: 45, analyzer: 90 }, 0, true, false)
      .length,
    2,
  );
  assert.equal(
    workshopReading(
      "coherence",
      { coherence: 0, wavelength: 550, separation: 0.3 },
      1,
    ).some(([s]) => s.includes("Период")),
    false,
  );
  const svg = renderToStaticMarkup(
    <PhysicsDrawing
      kind="polarizers"
      label="Скрещённые оси"
      p={{ middle: 90, analyzer: 45 }}
    />,
  );
  assert.equal(svg.match(/marker-end=/g)?.length, 1);
  for (const t of [0.001, 0.05, 0.1, 0.3]) {
    const s = rlAt(0.25, false, 20, 1, t);
    near(
      (rlAt(0.25, false, 20, 1, t + 1e-6).charge -
        rlAt(0.25, false, 20, 1, t - 1e-6).charge) /
        2e-6,
      s.current,
      1e-9,
    );
    assert.ok(s.current >= 0);
  }
  for (const phase of [0, 90, 180, 270])
    for (const weight of [0, 0.5, 1]) {
      const T = 4 / (3 * Math.PI);
      for (const x of [0, 0.2, 0.4, 0.5, 0.75, 1]) {
        const state = superpositionAt(x, weight, phase, 0);
        assert.ok(state.density >= 0);
        near(superpositionAt(x, weight, phase, T).density, state.density);
      }
    }
});
