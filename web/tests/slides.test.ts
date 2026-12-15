import { exampleDeck } from "../private/example";
import test from "node:test";
import assert from "node:assert/strict";
import { experiments } from "../src/platform/models";
import { example } from "../private/legacyExample";
import {
  blankSlide,
  importDecks,
  maxBackupBytes,
  newDraft,
  optionRemoved,
  problem,
  readDeck,
  replaceExperiment,
  validFormula,
  type Version,
} from "../src/platform/slides/deck";
import { acknowledged } from "../src/platform/slides/storage";

test("all plots round-trip through the editor with the exact control values", () => {
  const slides = experiments.map((e) => blankSlide("experiment", e.id));
  const deck = { title: "Библиотека", slides };
  assert.equal(slides.length, 32);
  assert.equal(problem(deck), undefined);
  assert.deepEqual(readDeck(deck), deck);
  for (const slide of slides) {
    const first = Object.keys(slide.parameters!)[0];
    if (first) {
      const bad = { ...slide, parameters: { ...slide.parameters } };
      const control = experiments.find((e) => e.id === slide.experiment)!
        .controls[0];
      bad.parameters[first] = control.min + 0.5 * control.step;
      assert.throws(() => readDeck({ ...deck, slides: [bad] }));
    }
  }
});
test("editing a model preserves authored titles and choosing it again preserves controls", () => {
  const e = blankSlide("experiment", "oscillator");
  e.parameters!.mass = 4;
  const next = experiments.find((x) => x.id !== "oscillator")!;
  assert.equal(replaceExperiment(e, "oscillator"), undefined);
  assert.equal(e.parameters!.mass, 4);
  assert.equal(replaceExperiment(e, next.id)?.title, next.title);
  assert.equal(
    replaceExperiment({ ...e, title: "Мой опыт" }, next.id)?.title,
    "Мой опыт",
  );
});
test("the correct option follows deletions, and removing the key requires a new choice", () => {
  const s = exampleDeck().slides.at(-1)!;
  for (let correct = 0; correct < s.options!.length; correct++) {
    for (let removed = 0; removed < s.options!.length; removed++) {
      const next = optionRemoved({ ...s, correct }, removed);
      if (correct === removed) assert.equal(next.correct, undefined);
      else assert.equal(next.options![next.correct!], s.options![correct]);
    }
  }
});
test("unfinished inputs remain editable, publishing catches duplicate options and malformed formulas", () => {
  const deck = exampleDeck();
  const s = deck.slides[3];
  assert.equal(problem(deck), undefined);
  s.correct = undefined;
  assert.equal(problem(readDeck(deck))?.index, 3);
  s.correct = 0;
  s.options = ["В два", "  В  ДВА "];
  assert.match(problem(deck)!.message, /отличаться/);
  s.options = ["Нет", "Да"];
  assert.equal(validFormula(String.raw`T=2\pi\sqrt{m/k}`), true);
  deck.slides[1].formula = String.raw`T=2\pi\sqrt{m/k`;
  assert.equal(problem(deck)!.index, 1);
  assert.equal(readDeck(deck).slides[1].formula, deck.slides[1].formula);
});
test("backups contain no trusted server identity or credentials, old books import as distinct decks", () => {
  const deck = exampleDeck();
  const [parsed] = importDecks(
    JSON.stringify({
      version: 1,
      deck: { ...deck, token: "ignore", id: "original", revision: 99 },
    }),
  );
  assert.deepEqual(parsed, deck);
  assert.notEqual(newDraft(parsed).id, newDraft(parsed).id);
  const legacy = importDecks(
    JSON.stringify({
      version: 1,
      lessons: [example, { ...example, id: "spring-2", questions: [] }],
    }),
  );
  assert.equal(legacy.length, 2);
  assert.deepEqual(
    legacy[0].slides.map((s) => s.kind),
    ["text", "experiment", "question"],
  );
  assert.equal(legacy[0].slides.at(-1)!.correct, 0);
  assert.equal(legacy[0].slides[0].text, example.text);
  const big = {
    title: "Длинный черновик",
    slides: Array.from({ length: 60 }, () => ({
      ...blankSlide("text"),
      text: "в".repeat(8000),
      formula: "x".repeat(1000),
    })),
  };
  const file = JSON.stringify({ version: 1, deck: big }, null, 2);
  assert.deepEqual(importDecks(file), [big]);
  assert.throws(() => importDecks("a".repeat(maxBackupBytes + 1)), /МиБ/);
});
test("damaged or unsuitable files are rejected before switching the open deck", () => {
  const first = exampleDeck().slides[0];
  for (const slides of [
    [],
    [first, first],
    [{ ...first, id: "../file" }],
    [{ ...first, kind: "embed" }],
    [{ ...first, kind: "experiment", experiment: "missing" }],
    [{ ...first, kind: "question", options: ["a", "b"], correct: 2 }],
    [{ ...first, kind: "question", options: ["a", "b"], correct: 0.5 }],
    Array.from({ length: 61 }, () => blankSlide("text")),
  ]) {
    assert.throws(() => readDeck({ title: "Лекция", slides }));
  }
  for (const s of [
    "{",
    "null",
    "[]",
    "{}",
    '{"version":2}',
    '{"version":1,"lessons":[]}',
  ])
    assert.throws(() => importDecks(s));
});
test("late acknowledgements only update revision metadata, never another edit or another draft", () => {
  const draft = newDraft(exampleDeck());
  const sent = {
    ...draft,
    pending: {
      mutation: "request",
      localMutation: draft.mutation,
      mode: "publish" as const,
    },
  };
  const version: Version = {
    id: draft.id,
    deck: draft.deck,
    title: draft.deck.title,
    revision: 1,
    published: 1,
    count: 4,
    questions: 1,
    updated: 1,
  };
  assert.equal(acknowledged(draft, sent, version).dirty, false);
  const typed = {
    ...draft,
    mutation: "different",
    deck: { ...draft.deck, title: "Новое название" },
  };
  const result = acknowledged(typed, sent, version);
  assert.equal(result.dirty, true);
  assert.equal(result.deck.title, "Новое название");
  assert.equal(result.published, 1);
  const fork = { ...typed, localId: "another" };
  assert.equal(acknowledged(fork, sent, version), fork);
});
