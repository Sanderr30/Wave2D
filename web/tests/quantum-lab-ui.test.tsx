import { after, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act, StrictMode } from "react";
import { DoubleSlit } from "../src/physics/doubleSlit.ts";
import {
  initialWave,
  saveWave,
  wavePotential,
  type WaveRun,
} from "../src/platform/quantumFiles.ts";
import { QuantumLab } from "../src/platform/QuantumLab.tsx";
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
const messages: any[] = [];
class WorkerStub {
  onmessage: ((e: any) => void) | null = null;
  onerror = null;
  closed = false;
  postMessage(m: any) {
    messages.push(m);
    if (m.type === "init")
      queueMicrotask(() => {
        if (!this.closed)
          this.onmessage?.({
            data: {
              type: "frame",
              generation: m.generation,
              density: new Float32Array(32768),
              time: m.run?.time ?? 0,
              norm: 1,
            },
          });
      });
  }
  terminate() {
    this.closed = true;
  }
}
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  localStorage: dom.window.localStorage,
  Worker: WorkerStub,
  devicePixelRatio: 1,
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
});
Object.defineProperty(dom.window.HTMLCanvasElement.prototype, "getContext", {
  value: () => ({
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: () => {},
    scale: () => {},
    save: () => {},
    restore: () => {},
    transform: () => {},
    fillRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    fill: () => {},
    stroke: () => {},
    fillText: () => {},
    drawImage: () => {},
  }),
});
const { createRoot } = await import("react-dom/client"),
  root = createRoot(document.getElementById("root")!);
after(async () => {
  await act(async () => root.unmount());
  dom.window.close();
});
test("StrictMode restores the checkpoint on both initialization passes and reset clears it", async () => {
  const potential = wavePotential("free"),
    sim = new DoubleSlit({ potential, absorb: false });
  sim.step(12);
  const run: WaveRun = {
    version: 1,
    kind: "wave2d",
    id: "checkpoint",
    title: "Checkpoint",
    createdAt: new Date().toISOString(),
    settings: { ...initialWave, absorb: false },
    potential: Array.from(potential),
    re: Array.from(sim.re),
    im: Array.from(sim.im),
    time: sim.time,
  };
  saveWave(run);
  await act(async () =>
    root.render(
      <StrictMode>
        <QuantumLab runId={run.id} />
      </StrictMode>,
    ),
  );
  const inits = messages.filter((m) => m.type === "init");
  assert.equal(inits.length, 2);
  assert.ok(inits.every((m) => m.run.time === run.time));
  assert.ok(
    document.querySelector(".model-chip")!.textContent!.includes("0,012"),
  );
  const count = messages.filter((m) => m.type === "init").length;
  for (const label of ["2D", "Оба вида", "3D", "Вращать", "Исходный ракурс"]) {
    const control = [...document.querySelectorAll("button")].find(
      (e) => e.textContent === label,
    )!;
    await act(async () =>
      control.dispatchEvent(
        new dom.window.MouseEvent("click", { bubbles: true }),
      ),
    );
    assert.equal(
      messages.filter((m) => m.type === "init").length,
      count,
      "View changes must not restart the solver",
    );
    assert.ok(
      document.querySelector(".model-chip")!.textContent!.includes("0,012"),
    );
  }
  const reset = [...document.querySelectorAll("button")].find(
    (e) => e.textContent === "С начала",
  )!;
  await act(async () =>
    reset.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })),
  );
  assert.equal(messages.at(-1).run, undefined);
  assert.equal(document.querySelector(".model-chip")!.textContent, "t = 0");
});
