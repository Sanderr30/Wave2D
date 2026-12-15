import { after, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { gsap } from "gsap";
import { AtomicLecture } from "../src/atomic/AtomicLecture";
import { AtomicDiagrams } from "../src/atomic/AtomicDiagrams";
import {
  atomicSceneIndex,
  useAtomicLecture,
} from "../src/atomic/useAtomicLecture";
import type { AtomicState } from "../src/atomic/useAtomicLecture";
import { SceneMenu } from "../src/components/SceneMenu";
import { atomic } from "../src/content/atomic";
import { setLanguage } from "../src/content/i18n";
import { LectureLibrary } from "../src/components/LectureLibrary";
const dom = new JSDOM(
  '<!doctype html><html><body><div id="root"></div></body></html>',
  { url: "http://localhost/#atomic/pauli" },
);
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  Node: dom.window.Node,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLSelectElement: dom.window.HTMLSelectElement,
  HTMLButtonElement: dom.window.HTMLButtonElement,
  IS_REACT_ACT_ENVIRONMENT: true,
});
dom.window.matchMedia = () => ({ matches: true }) as MediaQueryList;
let frameId = 0;
const frames = new Map<number, FrameRequestCallback>();
Object.assign(globalThis, {
  requestAnimationFrame: (cb: FrameRequestCallback) => {
    frames.set(++frameId, cb);
    return frameId;
  },
  cancelAnimationFrame: (id: number) => frames.delete(id),
});
const { createRoot } = await import("react-dom/client");
const host = document.getElementById("root")!,
  root = createRoot(host);
after(async () => {
  await act(async () => root.unmount());
  gsap.ticker.sleep();
  dom.window.close();
});
async function click(element: Element) {
  await act(async () =>
    element.dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true, detail: 1 }),
    ),
  );
}
async function input(
  element: HTMLInputElement | HTMLSelectElement,
  value: string,
) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      element instanceof dom.window.HTMLSelectElement
        ? dom.window.HTMLSelectElement.prototype
        : dom.window.HTMLInputElement.prototype,
      "value",
    )!.set!.call(element, value);
    element.dispatchEvent(
      new dom.window.Event(
        element instanceof dom.window.HTMLSelectElement ? "change" : "input",
        { bubbles: true },
      ),
    );
  });
}
async function route(hash: string) {
  await act(async () => {
    window.history.replaceState(null, "", hash);
    window.dispatchEvent(new dom.window.HashChangeEvent("hashchange"));
  });
}
test("all eleven scenes have independent deep links and menu entries, including keyboard access to the last scene", async () => {
  assert.equal(atomic.scenes.length, 11);
  assert.equal(new Set(atomic.scenes.map((s) => s.id)).size, 11);
  for (const [i, scene] of atomic.scenes.entries())
    assert.equal(atomicSceneIndex(`#atomic/${scene.id}`), i);
  const selected: number[] = [];
  await act(async () =>
    root.render(
      <SceneMenu
        scene={10}
        scenes={atomic.scenes}
        onSelect={(i) => selected.push(i)}
      />,
    ),
  );
  const trigger = host.querySelector(".menu-trigger")!;
  await act(async () =>
    trigger.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
      }),
    ),
  );
  assert.equal(document.activeElement, host.querySelectorAll("nav button")[10]);
  await click(host.querySelectorAll("nav button")[10]);
  assert.equal(selected.at(-1), 10);
  assert.ok(trigger.textContent!.includes("11 / 11"));
});
test("Pauli interactions reject duplicate spins, accept the opposite projection, and reset independently", async () => {
  await route("#atomic/pauli");
  await act(async () => root.render(<AtomicLecture />));
  assert.ok(host.querySelector("h1")!.textContent!.includes("One orbital."));
  await click(host.querySelector('[aria-label="Orbital 1: Add ↑"]')!);
  assert.ok(
    host.querySelector('[role="status"]')!.textContent!.includes("Pauli:"),
  );
  assert.equal(host.querySelectorAll(".spin-pair")[0].textContent, "↑");
  await click(host.querySelector('[aria-label="Orbital 1: Add ↓"]')!);
  assert.equal(host.querySelectorAll(".spin-pair")[0].textContent, "↑↓");
  await click(host.querySelector('[aria-label="Reset"]')!);
  assert.equal(host.querySelectorAll(".spin-pair")[0].textContent, "↑");
  assert.equal(host.querySelectorAll(".spin-pair")[1].textContent, "↑");
  assert.equal(host.querySelectorAll(".spin-pair")[2].textContent, "");
});
test("real controls preserve valid transitions and update calculated wavelength, Bohr charge, and E1 selection", async () => {
  await route("#atomic/spectra");
  assert.ok(host.textContent!.includes("656.1"));
  const selects = host.querySelectorAll("select");
  await input(selects[0], "2");
  assert.equal(host.querySelectorAll("select")[1].value, "1");
  assert.ok(host.textContent!.includes("121.5"));
  assert.equal(host.querySelectorAll("[data-wavelength]").length, 5);
  await input(selects[0], "6");
  await input(selects[1], "5");
  assert.equal(host.querySelectorAll("[data-wavelength]").length, 1);
  assert.ok(
    Number(
      host.querySelector("[data-wavelength]")?.getAttribute("data-wavelength"),
    ) > 7000,
  );
  await route("#atomic/spin");
  await input(host.querySelector("input[type=range]")!, "0");
  assert.equal(host.querySelectorAll("ellipse[cy='175']").length, 2);
  assert.ok(host.textContent!.includes("±½"));
  await input(host.querySelector("input[type=range]")!, "-1");
  const profile = host
    .querySelector("polyline")!
    .getAttribute("points")!
    .split(" ")
    .map((p) => Number(p.split(",")[1]));
  assert.ok(profile.every((y, i) => !i || Math.abs(y - profile[i - 1]) < 1.1));
  await route("#atomic/bohr");
  await input(host.querySelector("select")!, "2");
  assert.ok(host.textContent!.includes("-13.61"));
  assert.ok(host.textContent!.includes("105.8"));
  await route("#atomic/zeeman");
  assert.ok(
    host
      .querySelector(".transition-status")!
      .textContent!.includes("E1 allowed"),
  );
  await input(host.querySelector("select")!, "1");
  assert.equal(
    host.querySelector(".transition-status")!.textContent,
    "E1 forbidden",
  );
  assert.equal(host.querySelectorAll("[data-transition]").length, 0);
  await input(host.querySelector("select")!, "2");
  await input(host.querySelector("input[type=range]")!, "10");
  assert.equal(host.querySelectorAll("[data-transition]").length, 9);
  await click(host.querySelector(".atomic-controls button[aria-pressed]")!);
  assert.equal(host.querySelectorAll("[data-transition]").length, 0);
  assert.equal(
    host.querySelector(".transition-status")!.textContent,
    "E1 forbidden",
  );
  await route("#atomic/pauli");
});
test("quantum number controls clamp dependent values; scrub, reset, playback, and unmount clean up animation", async () => {
  let state: AtomicState;
  function Harness() {
    state = useAtomicLecture();
    return <div data-scene={state.scene} />;
  }
  await act(async () => root.render(<Harness />));
  await route("#atomic/orbitals");
  await act(async () => {
    state!.changeQuantum("n", 4);
    state!.changeQuantum("l", 3);
    state!.changeQuantum("m", -3);
  });
  assert.deepEqual(state!.qn, { n: 4, l: 3, m: -3 });
  await act(async () => state!.changeQuantum("n", 1));
  assert.deepEqual(state!.qn, { n: 1, l: 0, m: 0 });
  await route("#atomic/methane");
  await act(async () => state!.scrub(0.5));
  assert.equal(state!.time, 3);
  assert.equal(state!.running, false);
  await act(async () => state!.togglePlay());
  assert.equal(state!.running, true);
  const scheduled = [...frames.values()];
  frames.clear();
  await act(async () => scheduled.forEach((cb) => cb(performance.now() + 50)));
  assert.ok(state!.time > 3);
  await act(async () => state!.restart());
  assert.equal(state!.time, 0);
  assert.equal(state!.running, false);
  await act(async () => state!.scrub(1));
  assert.equal(state!.time, 6);
  await act(async () => state!.togglePlay());
  assert.equal(state!.time, 0);
  assert.equal(state!.running, true);
  await act(async () => root.render(<div />));
  assert.equal(frames.size, 0);
});
test("home-page metadata and the complete atomic lecture follow the Russian language selection", async () => {
  try {
    await act(async () => {
      setLanguage("ru");
      root.render(<LectureLibrary />);
    });
    const card = host.querySelector('[aria-label="Изучить строение атома"]')!;
    assert.equal(card.getAttribute("href"), "#atomic/rutherford");
    assert.ok(card.textContent!.includes("11 СЦЕН"));
    assert.equal(host.querySelectorAll(".lecture-card").length, 3);
    await route("#atomic/zeeman");
    await act(async () => root.render(<AtomicLecture />));
    assert.equal(
      host.querySelector("h1")!.textContent,
      "Поле разделяет спектральные линии.",
    );
    assert.ok(host.querySelector('[aria-label="Сбросить"]'));
    assert.ok(host.textContent!.includes("E1 разрешён"));
  } finally {
    await act(async () => {
      setLanguage("en");
      root.render(<div />);
    });
  }
});

test("an initial frame timestamp before effect setup cannot move the atom animation backwards", async () => {
  let state: AtomicState;
  function Harness() {
    state = useAtomicLecture(0);
    return <AtomicDiagrams state={state} />;
  }
  await act(async () => root.render(<Harness />));
  await act(async () => state!.togglePlay());
  const first = [...frames.values()];
  frames.clear();
  await act(async () => first.forEach((cb) => cb(performance.now() - 100)));
  assert.equal(state!.time, 0);
  assert.ok(host.querySelector("svg"));
  const next = [...frames.values()];
  frames.clear();
  await act(async () => next.forEach((cb) => cb(performance.now() + 50)));
  assert.ok(state!.time > 0);
  for (const circle of host.querySelectorAll("circle")) {
    assert.ok(Number.isFinite(Number(circle.getAttribute("cx"))));
    assert.ok(Number.isFinite(Number(circle.getAttribute("cy"))));
  }
  await act(async () => root.render(<div />));
});
