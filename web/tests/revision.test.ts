import { test } from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { course } from "../src/platform/course";
import { experiments } from "../src/platform/models";
import {
  teachingSteps,
  migrateHash,
  sceneFormula,
} from "../src/platform/teaching";
import {
  httpHost,
  validProgress,
  sameOriginPath,
  progressKey,
} from "../src/platform/host";
import { surfaceGridPoint } from "../src/platform/QuantumSurface";
import { planeProjection } from "../src/scenes/projection";
test("all course, model and migrated scene equations typeset without errors or unknown symbols", () => {
  const formulas = [
    ...course.flatMap((l) =>
      l.sections.flatMap((s) => (s.formula ? [s.formula] : [])),
    ),
    ...experiments.map((e) => e.formula),
    ...Object.values(sceneFormula).flat(),
  ];
  for (const formula of formulas)
    assert.match(
      katex.renderToString(formula, {
        strict: "error",
        throwOnError: true,
        trust: false,
      }),
      /katex-mathml/,
    );
});
test("all 25 original scenes live once in the unified course and old bookmarks reach them", () => {
  const seen = new Set<string>();
  for (const [id, steps] of Object.entries(teachingSteps)) {
    assert.equal(new Set(steps.map((s) => s.id)).size, steps.length);
    for (const [index, step] of steps.entries())
      if (step.kind === "scene") {
        assert.ok(!seen.has(step.id));
        seen.add(step.id);
        assert.equal(
          migrateHash(step.family === "quantum" ? step.id.slice(8) : step.id),
          `show/${id}/${index}`,
        );
      }
    assert.ok(steps.length >= 10);
    for (const step of steps)
      if (step.kind === "text" && step.text)
        assert.ok(step.text.length <= 260, `${id}: ${step.id}`);
  }
  assert.equal(seen.size, 25);
  assert.equal(migrateHash("sandbox"), "sandbox");
  assert.equal(migrateHash("collection"), "course");
});
test("the 3D drawing coordinates match the rendered plane after camera rotation", () => {
  for (const camera of [
    { yaw: 0, elevation: 0.48 },
    { yaw: 1.5, elevation: 0.9 },
    { yaw: -2.3, elevation: 0.2 },
  ])
    for (const [w, h] of [
      [800, 500],
      [300, 350],
    ])
      for (const [x, y] of [
        [0, 0],
        [-3, 2],
        [4, -2],
      ]) {
        const [px, py] = planeProjection(w, h, 1, camera)(x, y),
          p = surfaceGridPoint(px, py, w, h, camera, false)!;
        assert.ok(Math.abs(p.x - ((x + 6) / 12) * 256) < 1e-8);
        assert.ok(Math.abs(p.y - ((y + 4) / 8) * 128) < 1e-8);
      }
  assert.equal(
    surfaceGridPoint(-10, -10, 300, 300, { yaw: 0, elevation: 0.48 }, true),
    null,
  );
});
test("host adapter enforces origin, explicit JSON contract, credentials and CSRF header", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const request = (async (url: RequestInfo | URL, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const name = String(url).split("/").at(-1);
    return new Response(
      JSON.stringify(
        name === "session"
          ? { user: { id: "student", name: "Test" }, csrfToken: "csrf" }
          : name === "progress"
            ? { completed: [2], viewed: { "2/reading": "today" } }
            : name === "assistant"
              ? { answer: "Ответ" }
              : { url: "/exam/2" },
      ),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;
  const adapter = httpHost(
    { apiBase: "/api/wave2d" },
    "https://physics.example",
    request,
  );
  const session = await adapter.session();
  assert.equal(session.user?.id, "student");
  const p = await adapter.progress();
  await adapter.saveProgress(p, session.csrfToken);
  assert.equal(calls[2].init.credentials, "same-origin");
  assert.equal(
    (calls[2].init.headers as Record<string, string>)["X-CSRF-Token"],
    "csrf",
  );
  assert.equal(
    await adapter.ask(
      { lessonId: 2, context: "Поток", question: "Почему?" },
      "csrf",
    ),
    "Ответ",
  );
  assert.equal(await adapter.exam(2, "csrf"), "https://physics.example/exam/2");
  assert.throws(() =>
    httpHost(
      { apiBase: "https://untrusted.example" },
      "https://physics.example",
      request,
    ),
  );
  assert.throws(() =>
    sameOriginPath("javascript:alert(1)", "https://physics.example"),
  );
  assert.throws(() => validProgress({ completed: [99], viewed: {} }));
  assert.notEqual(progressKey("a"), progressKey("b"));
  assert.notEqual(progressKey(), progressKey("guest"));
});
test("host adapter reports HTTP errors and rejects malformed replies and external exam links", async () => {
  const adapter = (body: unknown, status = 200) =>
    httpHost(
      { apiBase: "/api" },
      "https://physics.example",
      (async () =>
        new Response(JSON.stringify(body), { status })) as typeof fetch,
    );
  await assert.rejects(() => adapter({}, 401).session(), /Войдите/);
  await assert.rejects(() => adapter({ user: { id: 42 } }).session(), /сессия/);
  await assert.rejects(
    () =>
      adapter({ answer: null }).ask({
        question: "?",
        context: "",
        lessonId: 1,
      }),
    /ответ/,
  );
  await assert.rejects(
    () => adapter({ url: "https://untrusted.example" }).exam(1),
    /домене/,
  );
});
