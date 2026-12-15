import { example } from "../private/legacyExample";
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLessons, lessonLimit } from "../src/platform/teacherLessons";

test("teacher file validation accepts lectures and practice, and rejects broken references and keys", () => {
  const parse = (...lessons: unknown[]) =>
    parseLessons(JSON.stringify({ version: 1, lessons }));
  assert.deepEqual(parse(example), [example]);
  assert.equal(parse({ ...example, questions: [] }).length, 1);
  assert.equal(parse({ ...example, text: "" }).length, 1);
  assert.throws(() => parseLessons("x".repeat(lessonLimit + 1)), /МиБ/);
  assert.throws(() => parse(example, example), /уникальный/);
  for (const bad of [
    null,
    { id: "../test" },
    { title: " " },
    { experiment: "not-a-model" },
    { text: "", questions: [] },
  ])
    assert.throws(() => parse(bad ? { ...example, ...bad } : bad));
  for (const bad of [
    { correct: 3 },
    { correct: -1 },
    { options: ["a", " a "] },
    { prompt: "" },
    { explanation: "" },
  ])
    assert.throws(() =>
      parse({ ...example, questions: [{ ...example.questions[0], ...bad }] }),
    );
});
