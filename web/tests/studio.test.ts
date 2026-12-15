import { exampleDeck } from "../private/example";
import test from "node:test";
import assert from "node:assert/strict";
import {
  quizDeck,
  templates,
  lectureDeck,
  visuals,
} from "../src/platform/slides/templates";
import { readDeck, problem, importDecks } from "../src/platform/slides/deck";
import {
  arrange,
  fittedLayout,
  adjust,
  removeBlock,
  freeArea,
} from "../src/platform/slides/blocks";
import {
  allCourses,
  sectionOf,
  courseHref,
  catalog,
  itemKey,
  arrangeCourse,
  assignTests,
  removeMaterial,
  lectureTests,
  itemHref,
  keepCourse,
  dropCourse,
  newCourse,
  localCourses,
  volatileCourse,
} from "../src/platform/slides/courses";
import { quizzes } from "../private/quizData";
import { course } from "../src/platform/course";
import { teachingSteps } from "../src/platform/teaching";

import { syllabus } from "../src/platform/syllabus";

test("each of the 32 lecture and 8 test templates exports an independent, complete deck", async (ctx) => {
  const mock = ctx.mock.method(globalThis, "fetch", async (url: string) => {
    const q = quizzes.find((q) =>
      url.endsWith("/practice/" + q.id + "/template"),
    );
    assert.ok(q);
    return Response.json(quizDeck(q));
  });
  assert.equal(
    templates.length,
    course.length + syllabus.length + quizzes.length,
  );
  const library = catalog([]);
  assert.deepEqual(
    library.filter((i) => sectionOf(i) !== "experiments").map(itemKey),
    templates.map((t) => t.id),
  );
  let count = 0;
  for (const t of templates) {
    const deck = await t.create();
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
    assert.equal(JSON.stringify({ version: 1, deck: await t.create() }), raw);
  }
  assert.equal(count, 433);
  assert.equal(mock.mock.callCount(), 16);
});
test("visual and interactive steps keep their original sequence and identities", () => {
  for (const lesson of course) {
    const deck = lectureDeck(lesson.id);
    const steps = teachingSteps[lesson.id];
    assert.equal(deck.slides.length, steps.length);
    deck.slides.forEach((s, i) => {
      const step = steps[i];
      assert.equal(s.title, step.title);
      if (step.id.startsWith("task-")) {
        assert.equal(s.text, step.text);
        if (lesson.id === 16)
          assert.equal(visuals.get(s.visual!)?.step.id, "atomic/orbitals");
        else
          assert.equal(
            s.experiment,
            lesson.id === 8 ? "wave" : lesson.experiment,
          );
      } else if (step.kind === "experiment")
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
    { layout: { title: { ...box, h: 564 } } },
    { layout: { title: { ...box, h: -1 } } },
    { parameters: { mass: 3 } },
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
  assert.deepEqual(adjust(b, -80, -20, "move"), { ...b, x: 0, y: 0 });
  assert.deepEqual(adjust(b, 999, 9999, "move"), { x: 700, y: 8000, w: 300 });
  assert.deepEqual(adjust(b, 999, 0, "e"), { ...b, w: 990 });
  assert.deepEqual(adjust(b, -999, 0, "e"), { ...b, w: 120 });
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
test("course order and return links cover all five kinds of material", () => {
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
  const items = [a[0], a[1], a.find((i) => itemKey(i) === "practice/quantum")!];
  assert.equal(arrangeCourse(items, 0, -1), items);
  assert.deepEqual(arrangeCourse(items, 0, 2), [items[2], items[1], items[0]]);
  assert.deepEqual(arrangeCourse(items, 1, 2), [items[0], items[2], items[1]]);
  assert.deepEqual(
    [
      ...items,
      ...["lecture/atomic-1", "lab/diode", "sandbox/quantum"].map((k) =>
        a.find((i) => itemKey(i) === k)!,
      ),
    ].map((i) => itemHref(i, "abc")),
    [
      "#plan/a?course=abc",
      "#lecture/1?course=abc",
      "#practice/quantum?course=abc",
      "#materials/1?course=abc",
      "#lab/diode?course=abc",
      "#sandbox/quantum?course=abc",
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

test("filling the space stays on this side of a neighbouring column, including flush rows", () => {
  const box = { x: 100, y: 140, w: 300 };
  assert.deepEqual(freeArea(box, 120, []), { x: 20, y: 20, w: 960, h: 520 });
  assert.deepEqual(
    freeArea(box, 120, [
      { x: 0, y: 20, w: 1000, height: 120 },
      { x: 500, y: 160, w: 400, height: 200 },
    ]),
    { x: 20, y: 140, w: 470, h: 400 },
  );
});
test("a question keeps its model and placement across JSON and survives removing either block", () => {
  const [, , model, question] = exampleDeck().slides;
  const combined = {
    ...question,
    experiment: model.experiment,
    parameters: model.parameters,
    layout: { model: { x: 50, y: 80, w: 510, h: 400 } },
  };
  const deck = readDeck({
    kind: "test",
    title: "Проверка",
    slides: [combined],
  });
  assert.equal(problem(deck), undefined);
  assert.deepEqual(deck.slides[0], combined);
  for (const k of ["model", "answers"]) {
    const copy = { ...combined, ...removeBlock(combined, k) };
    const result = readDeck({ title: "Копия", slides: [copy] }).slides[0];
    assert.equal(!!result.experiment, k === "answers");
    assert.equal(!!result.options, k === "model");
    assert.equal(result.kind, k === "model" ? "question" : "text");
  }
  assert.throws(() =>
    readDeck({ kind: "invalid", title: "Проверка", slides: [combined] }),
  );
  assert.match(
    problem({ kind: "test", title: "Проверка", slides: [model] })!.message,
    /вопрос/,
  );
});

test("course programs use the same resources and isolate local changes", () => {
  const library = catalog([]);
  const ids = new Map(library.map((i) => [itemKey(i), i]));
  assert.equal(ids.size, library.length);
  const bundled = allCourses();
  assert.equal(bundled.length, 2);
  for (const c of bundled) {
    const members = c.items.map((i) => ids.get(itemKey(i))!);
    assert.ok(members.every(Boolean), c.title);
    assert.equal(new Set(members).size, members.length);
    assert.equal(members.filter((i) => sectionOf(i) === "lectures").length, 16);
    assert.ok(members.some((i) => sectionOf(i) === "tests"));
    assert.ok(members.some((i) => sectionOf(i) === "experiments"));
    assert.equal(
      courseHref(c.id, "experiments"),
      courseHref(c.id) + "?tab=experiments",
    );
  }
  const changed = bundled[0];
  changed.items.pop();
  assert.notEqual(changed.items.length, allCourses()[0].items.length);
  const updated = allCourses([changed]);
  assert.equal(updated.length, 2);
  assert.deepEqual(updated[0], changed);
});

test("built-in programs link their own tests and respect an edited program with no assignments", () => {
  const [atomic, general] = allCourses();
  const library = new Map(catalog([]).map((r) => [itemKey(r), r]));
  for (const program of [atomic, general]) {
    const assigned = program.items.flatMap((i) =>
      lectureTests(program, itemKey(i), library).map(itemKey),
    );
    const available = program.items
      .filter((i) => i.kind === "practice")
      .map(itemKey);
    assert.deepEqual(new Set(assigned), new Set(available));
    assert.equal(assigned.length, available.length);
  }
  for (const q of quizzes) {
    assert.ok(
      lectureTests(general, "lecture/" + q.topic, library).some(
        (r) => r.id === q.id,
      ),
    );
  }
  const first = "lecture/atomic-1";
  assert.deepEqual(lectureTests(atomic, first, library).map(itemKey), [
    "practice/polarizers",
  ]);
  atomic.items[0].tests!.length = 0;
  assert.equal(lectureTests(allCourses()[0], first, library).length, 1);
  assert.deepEqual(lectureTests(allCourses([atomic])[0], first, library), []);
});

test("a shared test survives reordering and unlinking, and removing it clears all references in just this course", () => {
  const library = new Map(
    catalog([
      {
        id: "rl",
        kind: "test",
        title: "Тест",
        count: 1,
        questions: 1,
        updated: 0,
        revision: 1,
        published: 1,
      },
    ]).map((r) => [itemKey(r), r]),
  );
  const deck = library.get("deck/rl")!;
  const builtIn = library.get("practice/rl")!;
  const original = allCourses()[1]
    .items.filter((i) => i.kind === "lecture")
    .slice(1, 3);
  const added = assignTests(original, "lecture/2", [deck, builtIn, deck]);
  const both = assignTests(added, "lecture/3", [deck]);
  assert.deepEqual(both.map(itemKey), [
    "lecture/2",
    "lecture/3",
    "deck/rl",
    "practice/rl",
  ]);
  assert.deepEqual(both[0].tests, ["deck/rl", "practice/rl"]);
  const moved = arrangeCourse(both, 0, 1);
  const unlinked = assignTests(moved, "lecture/2", []);
  assert.equal(unlinked.length, 4);
  assert.deepEqual(unlinked[0].tests, ["deck/rl"]);
  assert.equal(unlinked[1].tests, undefined);
  const removed = removeMaterial(both, "deck/rl");
  assert.equal(removed.length, 3);
  assert.deepEqual(removed[0].tests, ["practice/rl"]);
  assert.equal(removed[1].tests, undefined);
  assert.deepEqual(both[0].tests, ["deck/rl", "practice/rl"]);
  const program = { ...newCourse(), items: both };
  library.set("deck/rl", { ...deck, available: false });
  assert.deepEqual(lectureTests(program, "lecture/2", library).map(itemKey), [
    "practice/rl",
  ]);
  library.set("deck/rl", { ...deck, format: "lecture" });
  assert.deepEqual(lectureTests(program, "lecture/3", library), []);
  assert.equal(
    itemHref(builtIn, program.id, true, "lecture/2"),
    "#practice/rl?course=" + program.id + "&lecture=lecture%2F2",
  );
});

test("each resize grip anchors the opposite corner even at slide boundaries", () => {
  const b = { x: 100, y: 100, w: 300, h: 120 };
  assert.deepEqual(adjust(b, 20, 15, "nw"), { x: 120, y: 115, w: 280, h: 105 });
  assert.deepEqual(adjust(b, 20, 15, "ne"), { x: 100, y: 115, w: 320, h: 105 });
  assert.deepEqual(adjust(b, 20, 15, "sw"), { x: 120, y: 100, w: 280, h: 135 });
  assert.deepEqual(adjust(b, 20, 15, "se"), { x: 100, y: 100, w: 320, h: 135 });
  assert.deepEqual(adjust(b, -999, -999, "nw"), { x: 0, y: 0, w: 400, h: 220 });
  assert.deepEqual(adjust(b, 999, 999, "se"), { ...b, w: 900, h: 563 });
  assert.deepEqual(adjust(b, 999, 999, "w"), { ...b, x: 280, w: 120 });
  assert.deepEqual(adjust(b, 999, 0, "w", undefined, 220), {
    ...b,
    x: 180,
    w: 220,
  });
  assert.deepEqual(adjust(b, -999, 0, "e", undefined, 220), { ...b, w: 220 });
  assert.deepEqual(adjust(b, -999, 999, "n", { height: 120, minimum: 80 }), {
    ...b,
    y: 140,
    h: 80,
  });
  assert.deepEqual(adjust(b, -999, -999, "s", { height: 120, minimum: 80 }), {
    ...b,
    h: 80,
  });
  assert.deepEqual(adjust(b, 10, 999, "e"), { ...b, w: 310 });
});

test("phone layout keeps question controls usable without modifying authored widths", () => {
  const boxes = {
    answers: { x: 810, y: 120, w: 190 },
    model: { x: 0, y: 120, w: 520 },
    title: { x: 10, y: 10, w: 980 },
  };
  const fitted = fittedLayout(boxes, 320)!;
  assert.equal(fitted.answers.w, 688);
  assert.equal(fitted.answers.x + fitted.answers.w, 1000);
  assert.equal(fitted.model.w, 688);
  assert.equal(fitted.title, boxes.title);
  assert.equal(boxes.answers.w, 190);
  assert.equal(boxes.model.w, 520);
  assert.equal(fittedLayout(boxes, 1400), boxes);
});
