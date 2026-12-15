import { example as legacyExample } from "../private/legacyExample";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { quizzes } from "../private/quizData";
import { investigations } from "../private/investigations";
import { strict as assert } from "node:assert";

const { example } = JSON.parse(
  await readFile("private/classroom-catalog.json", "utf8"),
);
const sample = example.slides.find(
  (p: { kind: string }) => p.kind === "question",
);
const questions = [
  ...legacyExample.questions,
  { id: sample.id, prompt: sample.title, explanation: sample.explanation },
  ...quizzes.flatMap((q) => q.questions),
  ...Object.values(investigations).flat(),
];
for (const path of await readdir("dist", { recursive: true })) {
  assert.doesNotMatch(
    path,
    /(^|\/)(private|classroom-catalog\.json|editor\.key|.*\.map)($|\/)/,
  );
  if (!/\.(js|css|html|json|txt)$/.test(path)) continue;
  const asset = await readFile(join("dist", path), "utf8");
  for (const q of questions) {
    for (const text of [q.prompt, q.explanation]) {
      const escaped = JSON.stringify(text).slice(1, -1);
      assert.ok(
        !asset.includes(text) && !asset.includes(escaped),
        "Private question or explanation " + q.id + " in " + path,
      );
    }
  }
}
const manifest = JSON.parse(
  await readFile("dist/course-manifest.json", "utf8"),
);
assert.equal(manifest.quizzes.length, quizzes.length);
assert.ok(manifest.quizzes.every((q: { questions?: unknown }) => !q.questions));
assert.ok(
  manifest.lessons.every((lesson: { steps: { kind: string }[] }) =>
    lesson.steps.every((step) => step.kind !== "audience"),
  ),
);
console.log(
  "Public assets checked against " +
    questions.length +
    " private questions and explanations.",
);
