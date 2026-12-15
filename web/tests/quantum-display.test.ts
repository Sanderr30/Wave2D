import { after, test } from "node:test";
import assert from "node:assert/strict";
import { gsap } from "gsap";
import { config, DoubleSlit } from "../src/physics/doubleSlit";
import {
  densityBrightness,
  densitySurface,
  surfaceGridPoint,
  surfaceProjection,
} from "../src/scenes/quantumProjection";
import { SceneRuntime } from "../src/scenes/SceneRuntime";
import { drawMeasuredPosition } from "../src/scenes/renderers/positionMeasurements";
import { drawPositionDistribution } from "../src/scenes/renderers/positionDistribution";
import { drawProbabilitySurface } from "../src/scenes/renderers/probabilitySurface";
import { defaultCamera } from "../src/scenes/projection";
import type { Layers, Point } from "../src/scenes/types";

function near(x: number, y: number, eps = 1e-8) {
  assert.ok(Math.abs(x - y) < eps, x + " ≠ " + y);
}

test("plan and relief are oriented alike, with brush and texel centres at solver coordinates", () => {
  for (const [w, h] of [
    [309, 397],
    [600, 300],
    [1024, 500],
  ])
    for (const flat of [true, false]) {
      const {
        sample,
        transform: [a, b, c, d, e, f],
      } = surfaceProjection(w, h, defaultCamera, flat);
      assert.ok(sample(10, 64)[0] < sample(128, 64)[0]);
      assert.ok(sample(128, 32)[1] > sample(128, 64)[1]);
      if (flat)
        near(a / (config.width / config.nx), -d / (config.height / config.ny));
      for (const [i, j] of [
        [0, 0],
        [255, 127],
        [128, 64],
        [91, 31],
      ]) {
        const px = a * (i + 0.5) + c * (j + 0.5) + e,
          py = b * (i + 0.5) + d * (j + 0.5) + f;
        near(sample(i, j)[0], px);
        near(sample(i, j)[1], py);
        assert.ok(px >= 0 && px <= w && py >= 0 && py <= h);
        const point = surfaceGridPoint(px, py, w, h, defaultCamera, flat)!;
        near(point.x, i);
        near(point.y, j);
      }
    }
  assert.equal(surfaceGridPoint(125, 20, 250, 450, defaultCamera, true), null);
});

test("narrow reflected wave: every vertex, including the peak above density one, is shown at linear height", () => {
  const sim = new DoubleSlit({ packet: { k: 14, sigmaX: 0.35, sigmaY: 0.6 } });
  sim.step(252);
  const field = sim.density(),
    peak = field.reduce((a, b) => Math.max(a, b), 0);
  assert.ok(peak > 1.8 && peak < 2);
  assert.ok(densityBrightness(peak) > densityBrightness(1));
  assert.equal(densityBrightness(2), 1);
  const w = 780,
    h = 400;
  for (const camera of [
    defaultCamera,
    { yaw: Math.PI / 2, elevation: 0.18 },
    { yaw: -1.3, elevation: 1.2 },
  ]) {
    const { project } = surfaceProjection(w, h, camera, false);
    const { x, y, scale } = densitySurface(w, h, camera, field);
    if (camera === defaultCamera) assert.equal(scale, 1);
    for (let k = 0; k < field.length; k++) {
      const expected = project(
        -6 + ((k % 256) * 12) / 256,
        -4 + (Math.floor(k / 256) * 8) / 128,
        0.23 * h * field[k] * scale,
      );
      near(x[k], expected[0], 0.0001);
      near(y[k], expected[1], 0.0001);
      assert.ok(y[k] > 0 && y[k] <= h);
    }
  }
  const extreme = new Float32Array(field.length);
  extreme[37 * 256 + 39] = 50;
  const mesh = densitySurface(w, h, defaultCamera, extreme);
  assert.ok(mesh.scale < 1 && mesh.scale > 0);
  near(mesh.y[37 * 256 + 39], 0.05 * h, 0.001);
});

// Record the drawing commands from the real scene without a GPU.
function record() {
  const lines: { points: Point[]; alpha: number }[] = [];
  const bins: number[] = [],
    markers: Point[] = [];
  let points: Point[] = [];
  const brush = {
    moveTo(x: number, y: number) {
      points = [[x, y]];
      return this;
    },
    lineTo(x: number, y: number) {
      points.push([x, y]);
      return this;
    },
    stroke({ alpha }: { alpha: number }) {
      if (points.length) lines.push({ points, alpha });
      points = [];
      return this;
    },
    circle(x: number, y: number) {
      markers.push([x, y]);
      return this;
    },
    rect(_x: number, y: number) {
      bins.push(y);
      return this;
    },
    poly() {
      return this;
    },
    fill() {
      return this;
    },
  };
  const label = { text: "", style: {}, position: { set() {} }, width: 0 };
  const layers = {
    grid: brush,
    lines: brush,
    glow: brush,
    details: brush,
    fill: brush,
    xLabel: { ...label },
    yLabel: { ...label },
    label,
  } as unknown as Layers;
  return { layers, label, lines, bins, markers };
}

Object.assign(globalThis, {
  window: { matchMedia: () => ({ matches: true }) },
});
after(() => gsap.ticker.sleep());

test("the slit lecture draws the complete reflected crest and keeps it on screen", () => {
  const runtime = new SceneRuntime({
    onTime() {},
    onComplete() {},
    onSimulationError() {},
  });
  const simulation = new DoubleSlit({ slitWidth: 0.3 });
  simulation.step(356);
  const field = simulation.density();
  const w = 700,
    h = 350;
  assert.ok(field.some((v) => v > 0.96));
  for (const camera of [
    defaultCamera,
    { yaw: Math.PI, elevation: 0.18 },
    { yaw: 1.2, elevation: 1.2 },
  ]) {
    const { layers, lines } = record();
    drawProbabilitySurface(layers, 5, w, h, {
      ...runtime.state,
      progress: 1,
      simulationMix: 1,
      camera,
      field,
      slitWidth: 0.3,
    });
    const rows = lines.filter((l) => l.points.length === config.nx);
    assert.equal(rows.length, config.ny);
    const { project } = surfaceProjection(w, h, camera, false);
    const unique = new Set<number>();
    for (const [j, line] of rows.entries()) {
      for (const [i, [x, y]] of line.points.entries()) {
        const index = j * config.nx + i;
        const reference = project(
          -6 + (i * 12) / 256,
          -4 + (j * 8) / 128,
          0.32 * h * field[index],
        );
        near(x, reference[0], 0.0001);
        near(y, reference[1], 0.0001);
        assert.ok(y > 0 && y < h);
        unique.add(index);
      }
    }
    assert.equal(unique.size, field.length);
  }
  const peak = new Float32Array(field.length);
  peak[53 * config.nx + 107] = 8;
  const { layers, lines, label } = record();
  drawProbabilitySurface(layers, 6, w, h, {
    ...runtime.state,
    progress: 1,
    simulationMix: 1,
    field: peak,
  });
  assert.match(label.text, /× 0\./);
  near(
    lines.filter((l) => l.points.length === config.nx)[53].points[107][1],
    h * 0.05,
    0.001,
  );
  runtime.destroy();
});

test("no invented measurement before play or after reset", () => {
  const runtime = new SceneRuntime({
    onTime() {},
    onComplete() {},
    onSimulationError() {},
  });
  try {
    runtime.setScene(1);
    const dot = () => {
      const out = record();
      drawMeasuredPosition(out.layers, 800, 400, runtime.state);
      return out.markers;
    };
    assert.deepEqual(dot(), []);
    runtime.tick(0.71, 0, true, []);
    assert.deepEqual(dot(), []);
    runtime.tick(0.02, 0, true, []);
    assert.ok(dot().length > 0);
    runtime.reset();
    assert.deepEqual(dot(), []);
  } finally {
    runtime.destroy();
  }
});

test("density stays positive throughout a crossfade, while complex amplitudes keep both signs", () => {
  const runtime = new SceneRuntime({
    onTime() {},
    onComplete() {},
    onSimulationError() {},
  });
  const base = 400 * 0.56;
  try {
    runtime.setScene(2);
    assert.equal(runtime.state.progress, 1, "paused theory in reduced motion");
    runtime.tick(0, 0, false, Array(48).fill(0));
    const draw = (mix: number) => {
      runtime.state.densityMix = mix;
      const out = record();
      drawPositionDistribution(out.layers, 800, 400, runtime.state);
      return out;
    };
    const density = draw(1),
      mid = draw(0.5),
      wave = draw(0);
    assert.equal(density.label.text, "N = 48");
    assert.equal(density.bins.length, 48);
    assert.ok(density.bins.every((y) => y >= 0 && y <= base));
    assert.deepEqual(wave.bins, []);
    assert.deepEqual(density.markers, []);
    assert.equal(wave.lines.length, 2);
    assert.equal(density.lines.length, 2); // curve and its glow
    assert.deepEqual(
      mid.lines.map((l) => l.points),
      [...density.lines, ...wave.lines].map((l) => l.points),
    );
    assert.ok(density.lines.every((l) => l.points.every(([, y]) => y <= base)));
    for (const { points } of wave.lines) {
      assert.ok(points.some(([, y]) => y < base));
      assert.ok(points.some(([, y]) => y > base));
    }
    runtime.tick(30, 30000, true, Array(480).fill(0));
    assert.equal(draw(1).label.text, "N = 960");
    runtime.reset();
    assert.equal(draw(1).label.text, "N = 0");
  } finally {
    runtime.destroy();
  }
});
