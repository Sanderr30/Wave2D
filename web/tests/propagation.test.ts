import { test } from "node:test";
import assert from "node:assert/strict";
import { config, barrierField, DoubleSlit } from "../src/physics/doubleSlit";
import { gaussian } from "../src/physics/gaussian";
import { wavePotential } from "../src/platform/quantumFiles";

const { nx, ny, width, height } = config;
const dx = width / nx,
  dy = height / ny;

function probability(sim: DoubleSlit, inside: (x: number) => boolean) {
  let total = 0;
  for (let i = 0; i < nx; i++) {
    if (!inside(-width / 2 + i * dx)) continue;
    for (let j = 0; j < ny; j++) {
      const index = j * nx + i;
      total += sim.re[index] ** 2 + sim.im[index] ** 2;
    }
  }
  return total * dx * dy;
}

test("every slider step preserves the requested wall area including sub-cell apertures", () => {
  for (let k = 0; k <= 115; k++) {
    const slit = k / 100;
    const field = barrierField(slit);
    const area =
      (field.reduce((s, v) => s + v, 0) * dx * dy) / config.barrierHeight;
    assert.ok(
      Math.abs(area - config.barrierWidth * (height - 2 * slit)) < 2e-8,
      String(slit),
    );
  }
  assert.deepEqual(wavePotential("slits"), new DoubleSlit().potential);
  assert.deepEqual(wavePotential("barrier", 60), barrierField(0, 60));
});

test("2D complex propagation matches the separable Gaussian including the phase from constant V", () => {
  const { x0 } = config;
  const packet = { k: 8, sigmaX: 0.35, sigmaY: 0.6 };
  const V = 17;
  const sim = new DoubleSlit({
    packet,
    absorb: false,
    potential: new Float32Array(nx * ny).fill(V),
  });
  sim.step(100);
  const t = sim.time;
  const c = Math.cos(V * t),
    s = Math.sin(V * t);
  let error = 0;
  for (let j = 0; j < ny; j++) {
    const b = gaussian(j * dy - height / 2, t, 0, packet.sigmaY, 0);
    for (let i = 0; i < nx; i++) {
      const a = gaussian(i * dx - width / 2, t, x0, packet.sigmaX, packet.k);
      const real = a.re * b.re - a.im * b.im,
        imaginary = a.re * b.im + a.im * b.re;
      error +=
        (sim.re[j * nx + i] - (real * c + imaginary * s)) ** 2 +
        (sim.im[j * nx + i] - (imaginary * c - real * s)) ** 2;
    }
  }
  // The infinite-domain Gaussian has tiny tails outside the periodic grid.
  assert.ok(Math.sqrt(error * dx * dy) < 1.1e-5);
  assert.ok(Math.abs(sim.norm() - 1) < 1e-10);
});

test("outgoing waves do not reappear across the FFT boundary as a transmitted packet", () => {
  const closed = new DoubleSlit({ slitWidth: 0 });
  closed.step(600);
  assert.ok(probability(closed, (x) => x < -0.1) > 0.98);
  closed.step(550);
  assert.ok(probability(closed, (x) => x > 0.1) < 1e-4);
  const fast = new DoubleSlit({
    barrier: false,
    packet: { k: 14, sigmaX: 0.5, sigmaY: 1.1 },
  });
  fast.step(800);
  assert.ok(probability(fast, (x) => x < 0) < 0.0002);
});

test("web grid agrees with the independent NumPy run at t = 0.6", () => {
  const sim = new DoubleSlit();
  sim.step(600);
  // sandbox/check_convergence.py, same geometry, time step and absorber.
  assert.ok(
    Math.abs(probability(sim, (x) => x > 0.2) - 0.3511692836102321) < 2e-7,
  );
  assert.ok(Math.abs(sim.norm() - 0.9921157637505142) < 2e-7);
});
