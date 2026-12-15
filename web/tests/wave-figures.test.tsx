import React from "react";
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { quadraticPacket } from "../src/physics/gaussian";
import {
  PhysicsDrawing,
  type DrawingKind,
} from "../src/platform/PhysicsDrawing";
import { teachingSteps } from "../src/platform/teaching";

function near(x: number, y: number, tolerance = 1e-8) {
  assert.ok(Math.abs(x - y) < tolerance, x + " vs " + y);
}

test("classical and free-particle packets agree with quadrature of their complex Fourier spectra", () => {
  for (const [k, omega, slope, curvature, sigma] of [
    [80, 10.4, 0.13, 0, 0.05],
    [80, 10.4, 0.11, 0.00055, 0.05],
    [2, 2, 2, 1, 0.9],
  ]) {
    for (const t of [-1.4, 0, 0.2, 1.8, 4])
      for (const offset of [-0.26, 0, 0.025, 0.1]) {
        const x0 = -0.2;
        const x = x0 + slope * t + offset;
        // Integrate over u=σ(k'-k). No fitted phase or measured width.
        let re = 0,
          im = 0;
        const du = 1 / 256;
        for (let j = -2048; j <= 2048; j++) {
          const u = j * du,
            q = u / sigma;
          const phase =
            (k + q) * x -
            q * x0 -
            (omega + q * slope + (q * q * curvature) / 2) * t;
          const weight =
            (du * Math.exp(-u * u)) /
            (Math.sqrt(Math.PI) * (2 * Math.PI * sigma * sigma) ** 0.25);
          re += weight * Math.cos(phase);
          im += weight * Math.sin(phase);
        }
        const got = quadraticPacket(
          x,
          t,
          x0,
          sigma,
          k,
          omega,
          slope,
          curvature,
        );
        near(got.re, re, 1e-11);
        near(got.im, im, 1e-11);
        near(got.density, re ** 2 + im ** 2, 1e-11);
      }
  }
});

const picture = (kind: DrawingKind, t = 0) =>
  JSDOM.fragment(
    renderToStaticMarkup(
      <PhysicsDrawing kind={kind} label="Иллюстрация" t={t} />,
    ),
  );
const points = (path: Element) =>
  path
    .getAttribute("d")!
    .slice(1)
    .split("L")
    .map((pair) => pair.split(",").map(Number));

test("the phase-gradient and uncertainty diagrams represent two different comparisons", () => {
  const densities = (t: number) =>
    [...picture("phase-shift", t).querySelectorAll("g path[stroke]")].map(
      points,
    );
  const atStart = densities(0);
  assert.equal(atStart.length, 2);
  assert.deepEqual(atStart[0], atStart[1]);
  const later = densities(5);
  for (const [i, data] of later.entries()) {
    const peak = data.reduce((a, b) => (a[1] < b[1] ? a : b));
    near(((peak[0] - 56) * 14) / 604 - 6, i * 3, 0.001);
  }
  for (const t of [0, Math.PI / 2, Math.PI]) {
    const widths = [
      ...picture("uncertainty", t).querySelectorAll("g text[fill]"),
    ].map((x) => Number(x.textContent!.split(" = ")[1].replace(",", ".")));
    assert.equal(widths.length, 2);
    near(widths[0] * widths[1], 0.5);
  }
});

test("six-slit picture suppresses third orders and Doppler example halves the detected frequency", () => {
  const orders = points(
    picture("grating").querySelector('path[stroke-width="2.5"]')!,
  );
  for (const m of [-3, -2, -1, 0, 1, 2, 3]) {
    const [x, y] = orders[(m + 4) * 120];
    near(x, 360 + m * 75);
    const beta = (Math.PI * m) / 3;
    near((258 - y) / 198, m === 0 ? 1 : (Math.sin(beta) / beta) ** 2, 0.00004);
  }
  const waves = [...picture("doppler").querySelectorAll("g path[stroke]")].map(
    points,
  );
  assert.deepEqual(
    waves.map(
      (path, i) =>
        path.filter(
          ([_, y], j) =>
            j > 0 && path[j - 1][1] < 92 + 155 * i && y >= 92 + 155 * i,
        ).length,
    ),
    [8, 4],
  );
});

test("the Snell ray and wavefronts agree at the interface in both media", () => {
  const figure = picture("refraction");
  const rays = [...figure.querySelectorAll("path[marker-end]")].map((p) =>
    p
      .getAttribute("d")!
      .slice(1)
      .split("L")
      .map((pair) => pair.split(" ").map(Number)),
  );
  assert.equal(rays.length, 2);
  for (const [i, [[x, y], [a, b]]] of rays.entries()) {
    const dx = a - x,
      dy = b - y;
    near(((i ? 1.5 : 1) * dx) / Math.hypot(dx, dy), Math.SQRT1_2);
    const crests = [
      ...figure.querySelectorAll("g[clip-path]")[i].querySelectorAll("path"),
    ].map((p) =>
      p
        .getAttribute("d")!
        .slice(1)
        .split("l")
        .map((pair) => pair.split(" ").map(Number)),
    );
    for (const [[, baseY], [tx, ty]] of crests) {
      near(baseY, 170);
      near(dx * tx + dy * ty, 0);
    }
    const separation =
      ((crests[1][0][0] - crests[0][0][0]) * dx) / Math.hypot(dx, dy);
    near(separation, i ? 32 : 48);
  }
});

test("each illustration stays paired with its subject across paragraph breaks", () => {
  for (const [lesson, id, visual] of [
    [2, "2-0", "solenoid"],
    [2, "2-1", "toroid"],
    [7, "3-0", "refraction"],
    [7, "3-1", "doppler"],
    [10, "1-1", "film"],
    [12, "0-0", "grating"],
    [14, "1-0", "uncertainty"],
    [14, "4-0", "phase-shift"],
    [15, "5-0", "diffraction"],
    [15, "5-1", "tunnel"],
  ] as const) {
    const step = teachingSteps[lesson].find((s) => s.id === "section-" + id);
    assert.ok(
      step?.kind === "text" && step.visual === visual,
      id + " " + visual,
    );
  }
});
