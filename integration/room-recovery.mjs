// Run from the repository after building bin/wave2d and web/dist.
// Only processes started here are stopped. No external service or real ID.
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { gif } from "../web/tests/imageFixtures.ts";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { wave2dRoomGateway } from "./room-gateway.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const dir = await mkdtemp(join(tmpdir(), "wave2d-recovery-"));
const secret = randomUUID();
const portGuard = createServer();
portGuard.listen(0, "127.0.0.1");
await once(portGuard, "listening");
const port = portGuard.address().port;
await new Promise((resolve) => portGuard.close(resolve));
const site = "https://course.example";
const base = site + "/wave2d/";
const upstream = "http://127.0.0.1:" + port + "/";
for (const [siteUrl, serverUrl] of [
  ["http://course.example/", upstream],
  [base, "http://other.example/"],
]) {
  assert.throws(
    () =>
      wave2dRoomGateway({
        publicBase: siteUrl,
        upstream: serverUrl,
        identityKey: secret,
        readSession: async () => null,
      }),
    /requires HTTPS/,
  );
}
let processUnderTest;
async function start() {
  processUnderTest = spawn("./start-defense.sh", [], {
    cwd: root,
    stdio: "ignore",
    env: {
      PATH: process.env.PATH,
      HOST: "127.0.0.1",
      PORT: String(port),
      WAVE2D_SLIDES_DIR: dir,
      WAVE2D_IDENTITY_KEY: secret,
      WAVE2D_ADMIN_ISU: "100001",
      WAVE2D_MOCK_ITMO: "0",
      WAVE2D_AI_PROVIDER: "off",
    },
  });
  for (let tries = 0; tries < 100; tries++) {
    if (processUnderTest.exitCode !== null) break;
    const ok = await fetch(upstream + "api/classroom/status").then(
      (r) => r.ok,
      () => false,
    );
    if (ok) return;
    await delay(50);
  }
  throw new Error("Standalone Wave2D did not start");
}
async function crash() {
  if (
    !processUnderTest ||
    processUnderTest.exitCode !== null ||
    processUnderTest.signalCode !== null
  )
    return;
  const exit = once(processUnderTest, "exit");
  processUnderTest.kill("SIGKILL");
  await exit;
}

const fakeSessions = new Map([
  ["teacher", { isu: "100001", role: "teacher" }],
  ["learner", { isu: "100002", role: "student" }],
  ["other", { isu: "100003", role: "student" }],
]);
const gateway = wave2dRoomGateway({
  publicBase: base,
  upstream,
  identityKey: secret,
  readSession: (request) =>
    fakeSessions.get(request.headers.get("cookie")) ?? null,
});
async function send(
  session,
  path,
  { token, body, status = 200, origin = site } = {},
) {
  const response = await gateway(
    new Request(base + "api/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Origin: origin,
        Cookie: session,
        "Content-Type": "application/json",
        "X-Wave2D-ISU": "999999",
        "X-Wave2D-Role": "admin",
        "X-Wave2D-Identity-Key": "untrusted",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  assert.equal(response.status, status, path + " returned " + response.status);
  assert.match(response.headers.get("cache-control"), /no-store/);
  return response.json();
}
const mediaId = createHash("sha256").update(gif).digest("hex");
async function media(session, data, status) {
  const upload = !data;
  const response = await gateway(
    new Request(base + "api/slides/media/" + (upload ? "upload" : "read"), {
      method: "POST",
      headers: {
        Cookie: session,
        Origin: site,
        "Content-Type": upload
          ? "application/octet-stream"
          : "application/json",
      },
      body: upload ? gif : JSON.stringify({ id: mediaId, ...data }),
    }),
  );
  assert.equal(response.status, status);
  assert.match(response.headers.get("cache-control"), /no-store/);
  if (status === 200 && !upload) {
    assert.equal(response.headers.get("content-type"), "image/gif");
    assert.equal(
      response.headers.get("cross-origin-resource-policy"),
      "same-origin",
    );
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), gif);
  } else if (status === 200) assert.equal((await response.json()).id, mediaId);
  else await response.body?.cancel();
}
try {
  await start();
  await media("guest", null, 403);
  await media("learner", null, 403);
  await media("teacher", null, 200);
  await media("teacher", {}, 200);
  await media("learner", {}, 404);
  assert.deepEqual(
    await send("teacher", "slides/media/check", { body: { ids: [mediaId] } }),
    { missing: [], bytes: gif.length },
  );
  const health = await fetch(upstream + "health");
  assert.equal(health.status, 200);
  assert.equal((await health.text()).trim(), "ok");
  const create = {
    title: "Период",
    slideId: "mass",
    requestId: randomUUID(),
    tickets: 1,
    slides: [
      {
        id: "mass",
        kind: "question",
        title: "Масса выросла вчетверо",
        options: ["Период × 2", "Период × 4"],
        correct: 0,
        explanation: "Корень из массы",
        extras: [
          { id: "anim", kind: "image", value: mediaId, alt: "Два кадра" },
        ],
      },
    ],
  };
  await send("guest", "slides/editor", { status: 403 });
  await send("learner", "slides/editor", { status: 403 });
  assert.equal((await send("teacher", "slides/status")).role, "admin");
  assert.equal((await send("learner", "slides/status")).role, "student");
  assert.ok(Array.isArray(await send("teacher", "slides/editor")));
  await send("teacher", "slides/rooms", {
    body: create,
    origin: "https://another.example",
    status: 403,
  });
  const made = await send("teacher", "slides/rooms", { body: create });
  const path = "classroom/rooms/" + made.code;
  const token = made.teacherToken;
  assert.equal(made.room.identified, true);
  await crash();
  await start();
  const recovered = await send("teacher", "slides/rooms", { body: create });
  assert.ok(recovered.teacherToken === token && recovered.code === made.code);
  const join = { clientId: randomUUID(), ticket: made.room.tickets[0] };
  await send("guest", path + "/join", { body: join, status: 403 });
  const student = await send("learner", path + "/join", {
    body: join,
    status: 201,
  });
  const seat = student.participantToken;
  const scoped = { room: made.code, token: seat };
  await media("learner", scoped, 200);
  await media("other", scoped, 404);
  await media("learner", { room: made.code }, 404);
  await send("learner", path + "/answer", {
    token: seat,
    body: { choice: 1, round: 1 },
  });
  await crash();
  await start();
  const back = await send("learner", path + "/join", {
    body: { clientId: randomUUID() },
    status: 201,
  });
  assert.ok(back.participantToken === seat);
  assert.equal(back.room.ownChoice, 1);
  await media("learner", scoped, 200);
  await send("other", path + "/join", { body: join, status: 403 });
  await send("other", path + "/answer", {
    token: seat,
    body: { choice: 0, round: 1 },
    status: 403,
  });
  await send("learner", path + "/answer", {
    token: seat,
    body: { choice: 0, round: 1 },
  });
  await send("teacher", path + "/action", {
    token,
    body: { action: "reveal", round: 1 },
  });
  await crash();
  await start();
  const projected = await send("teacher", path, { token });
  assert.equal(projected.phase, "revealed");
  assert.equal(projected.participants, 1);
  assert.deepEqual(projected.counts, [1, 0]);
  assert.ok(!JSON.stringify(projected).includes("100002"));
  await send("learner", path + "/results", { token: seat, status: 403 });
  await send("other", path + "/results", { token, status: 403 });
  const exportData = await send("teacher", path + "/results", { token });
  assert.deepEqual(exportData.people, [
    { number: 1, isu: "100002", ticket: 1 },
  ]);
  assert.deepEqual(exportData.rounds[0].answers, [0]);
  assert.ok(!JSON.stringify(exportData).includes(secret));
  assert.ok(!JSON.stringify(exportData).includes(seat));
  console.log(
    "OK: 3 abrupt restarts, QR, GIF, ticket, verified test identities, final choice and private export",
  );
} finally {
  await crash();
  await rm(dir, { recursive: true, force: true });
}
