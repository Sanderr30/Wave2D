import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { syllabus, sourceHref } from "../src/platform/syllabus";
import { course } from "../src/platform/course";
import { sourceFigures } from "../src/platform/sourceRefinements";
import { gradeQuiz } from "../src/platform/assessment";
import { quizzes } from "../private/quizData";
import {
  graphContext,
  workshopContext,
  referenceContext,
  quantumContext,
} from "../src/platform/assistantContext";
import {
  experimentById,
  defaults,
  sampleExperiment,
} from "../src/platform/models";
import { workshopById, workshopDefaults } from "../src/platform/workshops";
import { newerRoom, type Room } from "../src/platform/classroomClient";
test("roadmap points to course outlines, keeping original PDFs out of the public build", () => {
  assert.equal(syllabus.length, 16);
  assert.equal(new Set(syllabus.map((s) => s.id)).size, 16);
  for (const s of syllabus) {
    assert.equal(sourceHref(s.id), `#materials/${s.id}`);
    for (const id of s.topics) assert.ok(course.some((t) => t.id === id));
  }
  assert.ok(
    readdirSync("public/sources").every((name) => !name.endsWith(".pdf")),
  );
  for (const l of course)
    for (const s of l.sections)
      if (s.sourceRef) {
        const r = s.sourceRef,
          pdf = syllabus.find((s) => s.id === r.lecture)!;
        assert.ok(r.page > 0 && r.end >= r.page && r.end <= pdf.pages);
      }
  for (const figures of Object.values(sourceFigures))
    for (const f of figures)
      assert.ok(
        existsSync(
          `public/sources/figures/lecture-${String(f.lecture).padStart(2, "0")}-page-${f.page}.webp`,
        ),
      );
  assert.deepEqual(
    syllabus.filter((s) => s.topics.length === 0).map((s) => s.id),
    [3, 11, 12, 14, 15, 16],
  );
});
test("all independent quiz attempts require valid choices and grade complete answers", () => {
  assert.equal(quizzes.length, 8);
  assert.equal(quizzes.flatMap((q) => q.questions).length, 25);
  for (const q of quizzes) {
    assert.ok(q.questions.length >= 3);
    assert.equal(
      new Set(q.questions.map((q) => q.id)).size,
      q.questions.length,
    );
    assert.equal(gradeQuiz(q, {}).complete, false);
    const right = Object.fromEntries(q.questions.map((p) => [p.id, p.correct]));
    assert.deepEqual(gradeQuiz(q, right), {
      answered: q.questions.length,
      total: q.questions.length,
      correct: q.questions.length,
      complete: true,
    });
    right[q.questions[0].id] = 100;
    assert.equal(gradeQuiz(q, right).complete, false);
  }
});
test("graph context freezes selected point, units, parameters and a bounded sample of the displayed data", () => {
  const e = experimentById("malus")!,
    p = defaults(e),
    data = sampleExperiment(e, p),
    ctx = graphContext(e, p, data, 0.37),
    original = structuredClone(ctx);
  assert.deepEqual(
    ctx.graph!.selected,
    data[Math.round(0.37 * (data.length - 1))],
  );
  assert.ok(ctx.graph!.points.length <= 121);
  assert.equal(ctx.graph!.xUnit, e.xUnit);
  assert.equal(ctx.assumptions, e.assumption);
  assert.ok(ctx.sources.length);
  p[e.controls[0].key] = 123;
  data[0][0] = 456;
  assert.deepEqual(ctx, original);
});
test("workshop assistant captures switched circuit and removed filter instead of stale default conditions", () => {
  const p = workshopDefaults(workshopById("polarizers")!);
  const c = workshopContext("polarizers", p, 2, true, false, 0);
  assert.equal(c.state!.middleInserted, false);
  assert.match(c.formula!, /beta/);
  assert.ok(!c.formula!.includes("alpha"));
  assert.ok(c.readings!.some((r) => r.value < 1e-20));
  const rl = workshopContext(
    "rl",
    workshopDefaults(workshopById("rl")!),
    0.5,
    false,
    true,
    0.2,
  );
  assert.equal(rl.state!.sourceOn, false);
  assert.equal(rl.state!.initialCurrent, 0.2);
  assert.equal(rl.state!.animationTime, 0.5);
});
test("reference context retrieves traceable course passages and does not fabricate missing sources", () => {
  const c = referenceContext("поляризация");
  assert.ok(c.sources.length > 0 && c.sources.length <= 5);
  assert.ok(
    c.sources.every(
      (s) =>
        !s.title.includes("Много щелей") &&
        !s.title.includes("Три параметра решётки"),
    ),
  );
  for (const s of c.sources) {
    assert.ok(s.href.startsWith("#lecture/"));
    assert.ok(s.text.length > 20);
  }
  assert.deepEqual(referenceContext("xxxxxxxxxxxxxxxxxxxxx").sources, []);
});
test("late room snapshots cannot roll a participant back into an old round", () => {
  const newer = { code: "ABCDEF", sequence: 20, round: 2 } as Room,
    old = { code: "ABCDEF", sequence: 19, round: 1 } as Room;
  assert.equal(newerRoom(newer, old), newer);
  assert.equal(newerRoom(null, newer), newer);
  assert.equal(newerRoom(old, newer), newer);
});

test("quantum assistant summarizes a frozen density while preserving its integral and thin barriers", () => {
  const density = new Float32Array(256 * 128).fill(1 / 96),
    potential = new Float32Array(256 * 128);
  potential[130] = 600;
  const context = quantumContext(
    { k: 10, sigmaX: 0.5, sigmaY: 1, absorb: false },
    potential,
    { density, time: 0.006, norm: 1 },
  );
  const snapshot = context.spatialSnapshot!;
  assert.equal(snapshot.densityMeans.length, 512);
  assert.ok(
    Math.abs(
      (snapshot.densityMeans.reduce((a, b) => a + b, 0) * 96) / 512 - 1,
    ) < 1e-6,
  );
  assert.equal(Math.max(...snapshot.potentialMaxima), 600);
  density.fill(0);
  potential.fill(0);
  assert.ok(snapshot.densityMeans[0] > 0);
  assert.equal(Math.max(...snapshot.potentialMaxima), 600);
  assert.equal(context.state!.absorption, false);
});
