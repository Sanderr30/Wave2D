import test from "node:test";
import assert from "node:assert/strict";
import {
  quizDeck,
  templates,
  lectureDeck,
  visuals,
} from "../src/platform/slides/templates";
import {
  readDeck,
  problem,
  exampleDeck,
  importDecks,
} from "../src/platform/slides/deck";
import { arrange, adjust, removeBlock } from "../src/platform/slides/blocks";
import {
  catalog,
  itemKey,
  arrangeCourse,
  itemHref,
  keepCourse,
  dropCourse,
  newCourse,
  localCourses,
  volatileCourse,
} from "../src/platform/slides/courses";
import { quizzes } from "../src/platform/quizData";
import { course } from "../src/platform/course";
import { teachingSteps } from "../src/platform/teaching";

test("each of the 16 lecture and 8 test templates exports an independent, complete deck", () => {
  assert.equal(templates.length, course.length + quizzes.length);
  const library = catalog([]);
  assert.deepEqual(
    library.map(itemKey),
    templates.map((t) => t.id),
  );
  let count = 0;
  for (const t of templates) {
    const deck = t.create();
    assert.equal(deck.slides.length, t.count);
    count += t.count;
    const raw = JSON.stringify({ version: 1, deck });
    const imported = importDecks(raw)[0];
    assert.equal(problem(imported), undefined, t.id);
    assert.deepEqual(imported, JSON.parse(raw).deck);
    deck.slides[0].title = "Редакция";
    const q = deck.slides.find((s) => s.options);
    if (q) q.options![0] = "Другой ответ";
    const e = deck.slides.find((s) => s.parameters);
    if (e) e.parameters![Object.keys(e.parameters!)[0]] = 999999;
    assert.equal(JSON.stringify({ version: 1, deck: t.create() }), raw);
  }
  assert.equal(count, 301);
});
test("visual and interactive steps keep their original sequence and identities", () => {
  for (const lesson of course) {
    const deck = lectureDeck(lesson.id);
    const steps = teachingSteps[lesson.id];
    assert.equal(deck.slides.length, steps.length);
    deck.slides.forEach((s, i) => {
      const step = steps[i];
      assert.equal(s.title, step.title);
      if (step.kind === "experiment")
        assert.equal(s.experiment, step.experiment);
      else if (step.kind === "question") {
        assert.equal(s.reveal, true);
        assert.equal(s.text, step.answer);
      } else {
        assert.equal(visuals.get(s.visual!)?.step, step);
        assert.equal(s.formula, step.formula);
      }
    });
  }
  for (const q of quizzes) {
    const deck = quizDeck(q);
    assert.equal(deck.feedback, "end");
    deck.slides.forEach((s, i) =>
      assert.equal(
        s.options![s.correct!],
        q.questions[i].options[q.questions[i].correct],
      ),
    );
  }
});
test("JSON import rejects unknown content, invalid geometry and hidden data", () => {
  const base = { id: "test", kind: "text", title: "Текст" };
  const read = (update: object) =>
    readDeck({ title: "Курс", slides: [{ ...base, ...update }] });
  const box = { x: 100, y: 100, w: 400 };
  for (const value of [
    { layout: { title: { ...box, x: -1 } } },
    { layout: { title: { ...box, w: 901 } } },
    { layout: { text: { ...box, y: 8001 } } },
    { layout: { text: { ...box, x: 3.5 } } },
    { layout: { title: { ...box, w: 119 } } },
    { layout: { visual: box } },
    { layout: { constructor: box } },
    { layout: "left:0" },
    { layout: null },
    { noTitle: true },
    { noText: true, text: "Скрыто" },
    { noArt: true },
    { visual: "/external" },
    { reveal: true, noText: true },
    { visual: "5/section-0-0", reveal: true },
    { extras: [{ id: "extra", kind: "script", value: "test" }] },
    { extras: Array(2).fill({ id: "extra", kind: "text", value: "A" }) },
    { extras: [{ id: "../a", kind: "text", value: "A" }] },
    { extras: [{ id: "a", kind: "text", value: "x".repeat(2001) }] },
  ])
    assert.throws(() => read(value));
  assert.throws(() =>
    readDeck({ title: "Курс", slides: [base], feedback: "other" }),
  );
  const d = read({
    extras: [
      { id: "a", kind: "text", value: "Текст" },
      { id: "b", kind: "formula", value: "T=2" },
    ],
    layout: { "extra-a": box, "extra-b": box },
  });
  assert.equal(problem(d), undefined);
  d.slides[0].extras![1].value = "\\frac{";
  assert.match(problem(d)!.message, /формулу/);
  d.slides[0].extras![1].value = " ";
  assert.match(problem(d)!.message, /пустой блок/);
});
test("placement preserves adjacent columns, reflows tall blocks and clamps pointer motion", () => {
  const b = { x: 10, y: 15, w: 300 };
  assert.deepEqual(adjust(b, -80, -20, false), { ...b, x: 0, y: 0 });
  assert.deepEqual(adjust(b, 999, 9999, false), { x: 700, y: 8000, w: 300 });
  assert.deepEqual(adjust(b, 999, 0, true), { ...b, w: 990 });
  assert.deepEqual(adjust(b, -999, 0, true), { ...b, w: 120 });
  const blocks = [
    { ...b, id: "a", height: 115 },
    { ...b, x: 350, id: "b", height: 130 },
    { ...b, y: 22, id: "c", height: 115 },
    { ...b, w: 900, y: 45, id: "d", height: 40 },
  ];
  const placed = arrange(blocks, 6);
  assert.deepEqual(
    placed.map((t) => t.y),
    [15, 15, 136, 257],
  );
  assert.equal(blocks[2].y, 22);
});
test("removing a complete model or answer block drops its data and keeps the remaining layout", () => {
  const box = { x: 0, y: 0, w: 800 };
  for (const [slide, key] of [
    [exampleDeck().slides[2], "model"],
    [exampleDeck().slides[3], "answers"],
  ] as const) {
    slide.layout = { title: box, [key]: box };
    const removed = { ...slide, ...removeBlock(slide, key) };
    assert.deepEqual(removed.layout, { title: box });
    assert.equal(removed.kind, "text");
    for (const name of [
      "experiment",
      "parameters",
      "correct",
      "options",
      "explanation",
    ] as const)
      assert.equal(removed[name], undefined);
    assert.equal(
      problem(readDeck({ title: "Курс", slides: [removed] })),
      undefined,
    );
  }
});
test("two tabs keep both local course drafts, and removing one cannot delete the other", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const store: Record<string, string> = {};
  Object.defineProperties(store, {
    getItem: { value: (k: string) => store[k] ?? null },
    setItem: {
      value: (k: string, v: string) => {
        store[k] = v;
      },
    },
    removeItem: { value: (k: string) => delete store[k] },
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: store,
  });
  try {
    const c = newCourse();
    keepCourse(c, c);
    const v1 = keepCourse({ ...c, token: "one", title: "Весна" }, c);
    const v2 = keepCourse({ ...c, token: "two", title: "Осень" }, c);
    assert.notEqual(v1.localId, v2.localId);
    assert.equal(localCourses().drafts.length, 2);
    dropCourse(c);
    assert.equal(localCourses().drafts.length, 2);
    dropCourse(v2);
    assert.equal(localCourses().drafts[0].title, "Весна");
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
test("a full drive keeps the latest course in memory and forks after a concurrent write", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const store: Record<string, string> = {};
  let full = false;
  Object.defineProperties(store, {
    getItem: { value: (k: string) => store[k] ?? null },
    setItem: {
      value: (k: string, v: string) => {
        if (full) throw new DOMException("Full", "QuotaExceededError");
        store[k] = v;
      },
    },
    removeItem: { value: (k: string) => delete store[k] },
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: store,
  });
  try {
    const c = newCourse();
    keepCourse(c, c);
    full = true;
    const first = keepCourse({ ...c, token: "one", title: "Черновик" }, c);
    const second = keepCourse(
      { ...first, token: "two", title: "Зимний курс" },
      first,
    );
    assert.equal(volatileCourse(second), true);
    assert.deepEqual(localCourses().drafts, [second]);
    dropCourse(first);
    assert.deepEqual(localCourses().drafts, [second]);
    const other = { ...c, token: "other", title: "Весенний курс" };
    store[Object.keys(store)[0]] = JSON.stringify(other);
    full = false;
    const saved = keepCourse({ ...second, token: "three" }, second);
    assert.equal(volatileCourse(saved), false);
    assert.notEqual(saved.localId, other.localId);
    assert.equal(localCourses().drafts.length, 2);
    dropCourse(saved);
    assert.deepEqual(localCourses().drafts, [other]);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
test("course order and return links cover the three kinds of material", () => {
  const a = catalog([
    {
      id: "a",
      title: "План",
      updated: 0,
      revision: 1,
      published: 1,
      count: 1,
      questions: 0,
    },
  ]);
  const items = [a[0], a[1], a.at(-1)!];
  assert.equal(arrangeCourse(items, 0, -1), items);
  assert.deepEqual(arrangeCourse(items, 1, 2), [items[0], items[2], items[1]]);
  assert.deepEqual(
    items.map((i) => itemHref(i, "abc")),
    [
      "#deck/a?course=abc",
      "#show/1/0?course=abc",
      "#practice/quantum?course=abc",
    ],
  );
});

test("inline LaTeX is checked in all question fields and Markdown skips literal code", () => {
  const valid = {
    id: "test",
    kind: "question" as const,
    title: "Найдите $T$",
    options: ["1", "2"],
    correct: 1,
    text: "Величина $T$",
  };
  const check = (patch: object) =>
    problem({ title: "Вопрос", slides: [{ ...valid, ...patch }] })?.message;
  const broken = String.raw`$\frac{1}{2$`;
  assert.equal(check({}), undefined);
  for (const patch of [
    { title: broken },
    { text: broken },
    { options: ["1", broken] },
    { explanation: broken },
    { extras: [{ id: "b", kind: "text", value: broken }] },
  ]) {
    assert.match(check(patch) ?? "", /Слайд 1\. Проверьте формулу/);
  }
  assert.equal(check({ text: "`" + broken + "`" }), undefined);
  assert.equal(check({ text: "100 $ за 1 кг" }), undefined);
});
