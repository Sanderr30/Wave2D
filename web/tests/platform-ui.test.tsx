import { after, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act } from "react";
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  MutationObserver: dom.window.MutationObserver,
  localStorage: dom.window.localStorage,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  HTMLInputElement: dom.window.HTMLInputElement,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  },
  cancelAnimationFrame: (id: number) => frames.delete(id),
});
const { createRoot } = await import("react-dom/client");
const { Notices } = await import("../src/platform/Notices.tsx");
const { ExperimentPanel } = await import("../src/platform/ExperimentPanel.tsx");
const { experimentById } = await import("../src/platform/models.ts");
const { loadRuns } = await import("../src/platform/storage.ts");
const host = document.getElementById("root")!,
  root = createRoot(host);
after(async () => {
  await act(async () => root.unmount());
  dom.window.close();
});
const button = (text: string) =>
  [...host.querySelectorAll("button")].find((e) => e.textContent === text)!;
const click = async (el: Element) => {
  assert.ok(el);
  await act(async () =>
    el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })),
  );
};
test("shared panel saves, compares, resets and restores a real run", async () => {
  const e = experimentById("malus")!;
  await act(async () => root.render(<ExperimentPanel experiment={e} />));
  await click(button("Смесь 50/50"));
  assert.equal(
    (
      host.querySelector(
        '[aria-label="Доля линейной поляризации"]',
      ) as HTMLInputElement
    ).value,
    "0.5",
  );
  await click(button("Сохранить запуск"));
  assert.equal(loadRuns()[0].parameters.degree, 0.5);
  await click(button("Неполяризованный"));
  assert.equal(
    (
      host.querySelector(
        '[aria-label="Доля линейной поляризации"]',
      ) as HTMLInputElement
    ).value,
    "0",
  );
  const select = host.querySelector("select")!;
  await act(async () => {
    select.value = loadRuns()[0].id;
    select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  assert.ok(host.querySelector(".comparison-key"));
  assert.ok(host.querySelector('svg path[data-series="saved"]'));
  await click(button("Показать таблицу значений"));
  assert.ok(host.querySelectorAll("tbody tr").length > 20);
  await click(button("Сбросить"));
  assert.equal(
    (
      host.querySelector(
        '[aria-label="Доля линейной поляризации"]',
      ) as HTMLInputElement
    ).value,
    "1",
  );
  await act(async () =>
    root.render(
      <ExperimentPanel key="restore" experiment={e} initial={loadRuns()[0]} />,
    ),
  );
  assert.equal(
    (
      host.querySelector(
        '[aria-label="Доля линейной поляризации"]',
      ) as HTMLInputElement
    ).value,
    "0.5",
  );
});
test("physical time evolution and graph scanning have independent pause controls", async () => {
  await act(async () =>
    root.render(
      <ExperimentPanel key="wave" experiment={experimentById("wave")!} />,
    ),
  );
  await click(button("Изменять время"));
  assert.ok(button("Остановить эволюцию"));
  await click(button("Сбросить"));
  assert.ok(button("Изменять время"));
  await click(button("Пройти по графику"));
  assert.ok(button("Пауза"));
  await click(button("Пауза"));
  assert.ok(button("Пройти по графику"));
});

test("import freezes both clocks even if a frame fires before React commits the file", async () => {
  const { makeRun } = await import("../src/platform/storage");
  const { defaults } = await import("../src/platform/models");
  const e = experimentById("wave")!;
  const initial = { ...defaults(e), time: 0.4 };
  const file = {
    size: 300,
    text: async () => JSON.stringify(makeRun(e.id, initial, "Test snapshot")),
  };
  await act(async () =>
    root.render(
      <>
        <Notices />
        <ExperimentPanel key="import-wave" experiment={e} />
      </>,
    ),
  );
  await click(button("Изменять время"));
  await click(button("Пройти по графику"));
  assert.equal(frames.size, 2);
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [file] });
  await act(async () => {
    input.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    // Let file.text() resolve, then simulate a slow frame before effects run.
    await Promise.resolve();
    const now = performance.now() + 50;
    for (const [id, callback] of [...frames]) {
      if (frames.delete(id)) callback(now);
    }
  });
  const slider = (label: string) =>
    host.querySelector<HTMLInputElement>('input[aria-label="' + label + '"]')!;
  assert.equal(slider("Момент времени").value, "0.4");
  assert.equal(slider("Положение маркера").value, "0");
  assert.equal(frames.size, 0);
  assert.ok(button("Изменять время"));
  assert.ok(button("Пройти по графику"));
  assert.match(
    document.querySelector(".wave-toast")!.textContent!,
    /Параметры восстановлены/,
  );
  assert.doesNotMatch(host.textContent!, /Параметры восстановлены/);
});
