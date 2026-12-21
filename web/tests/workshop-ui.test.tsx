import { after, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act } from "react";
const dom = new JSDOM('<div id="root"></div>', {
  url: "http://localhost/#sandbox/polarizers",
  pretendToBeVisual: true,
});
let now = 0,
  next = 0;
const frames = new Map<number, FrameRequestCallback>();
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  location: dom.window.location,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
  performance: { now: () => now },
  requestAnimationFrame: (fn: FrameRequestCallback) => {
    frames.set(++next, fn);
    return next;
  },
  cancelAnimationFrame: (id: number) => frames.delete(id),
});
const { createRoot } = await import("react-dom/client");
const { WorkshopScene } = await import("../src/platform/WorkshopScene");
const root = createRoot(document.getElementById("root")!);
after(async () => {
  await act(async () => root.unmount());
  dom.window.close();
});
const click = async (label: string) => {
  const b = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === label,
  );
  assert.ok(b, label);
  await act(async () => {
    b.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
};
const readings = () =>
  document.querySelector(".workshop-readings")!.textContent;
test("polarizer removal updates equation and its shared settings restore the actual experiment", async () => {
  await act(async () =>
    root.render(<WorkshopScene key="polar" id="polarizers" />),
  );
  assert.match(readings(), /0,125/);
  await click("Убрать средний фильтр");
  assert.match(readings(), /Выход0 I₀/);
  assert.equal(document.querySelectorAll(".polar-angles :disabled").length, 5);
  assert.equal(document.querySelectorAll(".katex-error").length, 0);
  assert.ok(document.querySelector(".katex"));
  await click("Ссылка на настройки");
  const link = (
    document.querySelector('[aria-label="Ссылка на опыт"]') as HTMLInputElement
  ).value;
  const state = JSON.parse(
    new URLSearchParams(new URL(link).hash.split("?")[1]).get("settings")!,
  );
  assert.equal(state.$inserted, false);
  assert.equal(state.analyzer, 90);
  await act(async () =>
    root.render(
      <WorkshopScene key="restore" id="polarizers" initial={state} />,
    ),
  );
  assert.match(readings(), /Выход0 I₀/);
  await click("Вставить средний фильтр");
  assert.match(readings(), /0,125/);
  for (const angle of [30, 60]) {
    await click(angle + "°");
    assert.equal(
      document.querySelector('.polar-angles [aria-pressed="true"]')
        ?.textContent,
      angle + "°",
    );
    assert.match(readings(), /Выход0,094 I₀/);
  }
});
test("RL UI preserves current when source switches off and then lets it decay", async () => {
  await act(async () => root.render(<WorkshopScene key="rl" id="rl" />));
  const advance = async (count: number) => {
    for (let i = 0; i < count; i++)
      await act(async () => {
        now += 50;
        const callbacks = [...frames.values()];
        frames.clear();
        callbacks.forEach((fn) => fn(now));
      });
  };
  const current = () => {
    const span = [
      ...document.querySelectorAll(".workshop-readings > span"),
    ].find((s) => s.textContent?.startsWith("Ток"))!;
    return Number(
      span
        .querySelector("strong")!
        .textContent.replace(" А", "")
        .replace(",", "."),
    );
  };
  await click("Запустить");
  await advance(20);
  const before = current();
  assert.ok(before > 0.15 && before < 0.17);
  await click("Отключить источник");
  assert.equal(current(), before);
  await advance(20);
  assert.ok(current() < before * 0.4 && current() > 0);
  await click("Пауза");
  const stopped = current();
  await advance(20);
  assert.equal(current(), stopped);
});
