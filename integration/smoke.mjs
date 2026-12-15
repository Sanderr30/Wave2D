// Inspect the public surface. Create a temporary room only on an opt-in loopback demo.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = new URL(process.argv[2] || "http://127.0.0.1:8080/");
if (!base.pathname.endsWith("/"))
  throw new Error("Include a trailing slash in the site URL");
async function check(path, body, token, status = 200, lecturer = false) {
  const res = await fetch(new URL(path, base), {
    method: body ? "POST" : "GET",
    signal: AbortSignal.timeout(10000),
    redirect: "error",
    headers: {
      Origin: base.origin,
      ...(lecturer ? { "X-Wave2D-Demo": "teacher" } : {}),
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body && JSON.stringify(body),
  });
  assert.equal(res.status, status, path + " returned HTTP " + res.status);
  if (status !== 200 && status !== 201) return;
  return res.headers.get("content-type")?.includes("application/json")
    ? res.json()
    : res.text();
}

assert.equal((await check("health")).trim(), "ok");
const html = await check("./");
assert.match(html, /src="\.\/wave2d-config\.js"/);
assert.match(await check("wave2d-config.js"), /WAVE2D_CONFIG/);
const scripts = [...html.matchAll(/src="(\.\/assets\/[^"]+\.js)"/g)];
assert.ok(scripts.length > 0);
for (const [, path] of scripts)
  assert.doesNotMatch(await check(path), /<!doctype html>/i);
assert.ok(
  (await check("course-manifest.json")).experiments.some(
    (e) => e.id === "coherent-oscillator",
  ),
);
for (const path of [
  "teacher/lessons.json",
  "classroom-catalog.json",
  "private/classroom-catalog.json",
])
  await check(path, undefined, null, 404);
const info = await check("api/slides/status");
assert.equal(info.role, "guest");
assert.equal((await check("api/classroom/status")).available, true);
assert.equal(typeof (await check("api/study/status")).available, "boolean");
assert.equal((await check("api/slides/status")).enabled, true);
assert.ok(Array.isArray(await check("api/slides/public")));
const courses = await check("api/slides/courses");
assert.ok(Array.isArray(courses));
for (const course of courses) {
  assert.ok(course.revision > 0 && course.revision === course.published);
  assert.ok(Array.isArray(course.items));
  assert.equal(course.mutation, undefined);
  assert.equal(course.digest, undefined);
}
if (courses.length) {
  const view = await check("api/slides/courses/" + courses[0].id);
  assert.equal(view.id, courses[0].id);
}
await check("api/slides/editor", undefined, null, 403);
await check("api/slides/editor-courses", undefined, null, 403);
const rooms = "api/classroom/rooms";
const creation = {
  modelId: "polarizers",
  questionId: "measure-filter",
  parameters: { middle: 45, analyzer: 90 },
  requestId: randomUUID(),
};
await check("api/slides/editor-example", undefined, null, 403);
await check("api/slides/practice/induction/template", undefined, null, 403);
await check(
  "api/slides/present/audience/polarizers/measure-filter",
  undefined,
  null,
  403,
);
await check(rooms, creation, null, 403);
if (!info.mock) {
  assert.equal(
    (await check("api/slides/status", undefined, null, 200, true)).role,
    "guest",
  );
  console.log(
    "OK: public assets, course API, private catalog and role restrictions",
  );
} else {
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname));
  const { code, teacherToken, room } = await check(
    rooms,
    creation,
    null,
    201,
    true,
  );
  await check(rooms + "/" + code + "/results", undefined, teacherToken, 403);
  const path = rooms + "/" + code;
  const { participantToken } = await check(
    path + "/join",
    { clientId: randomUUID() },
    null,
    201,
  );
  const action = { round: room.round, action: "reveal" };
  await check(path + "/action", action, participantToken, 403);
  const response = await check(
    path + "/answer",
    { round: room.round, choice: 0 },
    participantToken,
  );
  assert.equal(response.answered, 1);
  assert.equal(response.correct, undefined);
  assert.equal(response.counts, undefined);
  const result = await check(path + "/action", action, teacherToken, 200, true);
  assert.equal(result.phase, "revealed");
  assert.equal(result.answered, 1);
  assert.equal(result.correct, 0);
  assert.equal(result.counts[0], 1);
  assert.equal(
    (await check(path, undefined, participantToken)).phase,
    "revealed",
  );
  console.log(
    "OK: site, assets, courses, catalog, APIs, room, participant, vote and teacher reveal",
  );
}
