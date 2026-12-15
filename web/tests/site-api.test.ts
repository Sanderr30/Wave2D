import { test } from "node:test";
import assert from "node:assert/strict";
import { wave2dApi } from "../../integration/site-api.mjs";

const origin = "https://course.example";
const progress = {
  completed: [5],
  viewed: { "5/experiment/oscillator": "2026-01-02T00:00:00Z" },
};
test("the site adapter binds progress to the verified session and rejects unexpected input", async () => {
  let id = "";
  const saved = new Map<string, unknown>();
  const request = wave2dApi({
    origin,
    readSession: () =>
      id ? { id, name: "Student", csrfToken: "session-" + id } : null,
    progress: {
      load: (user: string) => saved.get(user),
      save: (user: string, value: unknown) => saved.set(user, value),
    },
  });
  const call = (
    path: string,
    body?: unknown,
    token = "session-a",
    site = origin,
  ) =>
    request(
      new Request(origin + "/api/wave2d/" + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          origin: site,
          "content-type": "application/json",
          "x-csrf-token": token,
        },
        body: JSON.stringify(body),
      }),
    );
  assert.deepEqual(await (await call("session")).json(), { user: null });
  assert.equal((await call("progress")).status, 401);
  id = "a";
  const session = await call("session");
  assert.equal(session.headers.get("cache-control"), "no-store");
  assert.equal((await session.json()).csrfToken, "session-a");
  assert.equal((await call("progress", progress, "", origin)).status, 403);
  assert.equal(
    (await call("progress", progress, "session-a", "https://other.example"))
      .status,
    403,
  );
  assert.equal(
    (await call("progress", { ...progress, completed: [17] })).status,
    400,
  );
  assert.equal(
    (await call("progress", { ...progress, viewed: { "5/reading": "?" } }))
      .status,
    400,
  );
  assert.equal((await call("progress", "x".repeat(65536))).status, 413);
  assert.equal(saved.size, 0);
  assert.equal(
    (await call("progress", { ...progress, user: "b" })).status,
    204,
  );
  assert.deepEqual(saved.get("a"), progress);
  assert.equal(saved.has("b"), false);
  id = "b";
  assert.equal((await call("progress")).status, 403);
  assert.equal((await call("progress", progress)).status, 403);
  assert.deepEqual(
    await (await call("progress", undefined, "session-b")).json(),
    { completed: [], viewed: {} },
  );
});

test("a login-only site does not need a progress store or expose provider tokens", async () => {
  const request = wave2dApi({
    origin,
    readSession: () => ({ id: "local", name: "Test", accessToken: "private" }),
  });
  const session = await request(new Request(origin + "/api/wave2d/session"));
  assert.deepEqual(await session.json(), {
    user: { id: "local", name: "Test" },
  });
  assert.equal(
    (await request(new Request(origin + "/api/wave2d/progress"))).status,
    404,
  );
});

test("the optional account role comes only from the site and unknown roles stay hidden", async () => {
  for (const role of ["student", "teacher", "admin", "other", undefined]) {
    const handle = wave2dApi({
      origin,
      readSession: () => ({ id: "course-user", name: "Имя", role }),
    });
    const response = await handle(new Request(origin + "/api/wave2d/session"));
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.user.role, role === "other" ? undefined : role);
  }
});
