// One class on a disposable local Wave2D deployment. Never takes a remote URL.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { request as httpsRequest } from "node:https";

const port = Number(process.env.WAVE2D_TEST_PORT || 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("Invalid WAVE2D_TEST_PORT");
// HTTPS uses the local Caddy certificate trusted via NODE_EXTRA_CA_CERTS.
const origin = new URL(
  (process.env.WAVE2D_TEST_HTTPS === "1"
    ? "https://localhost:"
    : "http://127.0.0.1:") + port,
).origin;
const size = 250;
const batch = Number(process.env.WAVE2D_TEST_BATCH || size);
if (!Number.isInteger(batch) || batch < 1 || batch > size)
  throw new Error("Invalid WAVE2D_TEST_BATCH");
const participants = Array.from({ length: size }, (_, i) => ({
  clientId: randomUUID(),
  token: "",
  choice: i % 3,
}));
const timings = [];
const tickets = process.env.WAVE2D_TEST_TICKETS === "1";
// Self-contained for the HTTPS runner, which mounts only this file.
const gif = Buffer.from(
  "R0lGODlhGAAQAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAGAAQAIAAAAD///8CE4SPqcuN4aKctNqLs968+w+GQAEAIfkEAAoAAAAsAAAAABgAEACAAAAA////AhOEj6nL7Q+jnCjQi7PevPsPhkABADs=",
  "base64",
);
const mediaID = createHash("sha256").update(gif).digest("hex");
const adminPort = Number(process.env.WAVE2D_TEST_HOST_PORT || port);
if (!Number.isInteger(adminPort) || adminPort < 1 || adminPort > 65535)
  throw new Error("Invalid WAVE2D_TEST_HOST_PORT");
const local = "http://127.0.0.1:" + adminPort;

// In check-https.sh the runner shares the web container's network. Connect
// to the Caddy service over the bridge, but verify the same localhost
// certificate, SNI, Host and Origin as on the published port.
function requestViaCaddy(url, options) {
  const target = new URL(url);
  assert.equal(target.origin, "https://localhost");
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        hostname: "https",
        port: 443,
        servername: target.hostname,
        path: target.pathname,
        method: options.method,
        signal: options.signal,
        headers: { ...options.headers, Host: target.host },
      },
      async (res) => {
        try {
          const data = [];
          for await (const part of res) data.push(part);
          resolve(
            new Response(Buffer.concat(data), {
              status: res.statusCode,
              headers: res.headers,
            }),
          );
        } catch (e) {
          reject(e);
        }
      },
    );
    req.on("error", reject);
    req.end(options.body);
  });
}

async function request(
  path,
  {
    body,
    token,
    lecturer = false,
    status = 200,
    scope = "classroom",
    method = body ? "POST" : "GET",
  } = {},
) {
  const started = performance.now();
  const site = lecturer ? local : origin;
  const send =
    process.env.WAVE2D_TEST_DOCKER_TLS === "1" && !lecturer
      ? requestViaCaddy
      : fetch;
  const binary = Buffer.isBuffer(body);
  const response = await send(site + "/api/" + scope + "/" + path, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: {
      Origin: site,
      ...(lecturer ? { "X-Wave2D-Demo": "admin" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body
        ? {
            "Content-Type": binary
              ? "application/octet-stream"
              : "application/json",
          }
        : {}),
    },
    body: binary ? body : body && JSON.stringify(body),
  });
  assert.equal(response.status, status, path + " returned " + response.status);
  assert.match(response.headers.get("cache-control") || "", /no-store/);
  if (path === "media/read" && status === 200) {
    assert.equal(response.headers.get("content-type"), "image/gif");
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.equals(gif));
    timings.push(performance.now() - started);
    return;
  }
  const data = await response.json();
  if (status < 400) timings.push(performance.now() - started);
  return data;
}

// Use the loopback lecturer session for authoring and the public URL for students.
async function startLecture() {
  const id = randomUUID();
  const author = { scope: "slides", lecturer: true };
  const upload = await request("media/upload", { ...author, body: gif });
  assert.equal(upload.id, mediaID);
  const saved = await request("editor/" + id, {
    ...author,
    method: "PUT",
    body: {
      base: 0,
      mutation: randomUUID(),
      mode: "draft",
      deck: {
        title: "Проверка голосования · " + id.slice(0, 8),
        slides: [
          {
            id: "mass",
            kind: "question",
            title:
              "Как изменится период пружинного маятника при увеличении массы вчетверо?",
            text: "Жёсткость постоянна, трения нет.",
            extras: [
              { id: "axes", kind: "image", value: mediaID, alt: "Осциллятор" },
            ],
            options: ["Удвоится", "Не изменится", "Уменьшится вдвое"],
            correct: 0,
          },
          {
            id: "spring",
            kind: "question",
            title: "Как изменится период при увеличении жёсткости вчетверо?",
            text: "Масса постоянна, трения нет.",
            options: ["Удвоится", "Не изменится", "Уменьшится вдвое"],
            correct: 2,
          },
        ],
      },
    },
  });
  const started = await request("editor/" + id + "/rooms", {
    ...author,
    body: {
      revision: saved.revision,
      slideId: "mass",
      requestId: randomUUID(),
      tickets: size,
    },
  });
  assert.equal(new Set(started.room.tickets).size, size);
  return started;
}

const service = await request("status");
assert.equal(service.version, 1);
assert.equal(service.available, true);
const start = tickets
  ? await startLecture()
  : await request("rooms", {
      lecturer: true,
      body: {
        modelId: "polarizers",
        questionId: "measure-filter",
        parameters: { middle: 45, analyzer: 90 },
        requestId: randomUUID(),
      },
      status: 201,
    });
const room = "rooms/" + start.code;
const instructor = { lecturer: true, token: start.teacherToken };
const action = (body) => request(room + "/action", { ...instructor, body });
const join = (clientId, status = 201, ticket) =>
  request(room + "/join", { body: { clientId, ticket }, status });
const answer = (student, round, status = 200) =>
  request(room + "/answer", {
    token: student.token,
    body: { round, choice: student.choice },
    status,
  });
// Finish the whole batch even when a connection fails. Stopping at the first
// rejection would cancel other clients and contaminate nginx's error counts.
async function all(task) {
  const results = [];
  for (let offset = 0; offset < size; offset += batch) {
    const group = participants.slice(offset, offset + batch);
    results.push(
      ...(await Promise.allSettled(
        group.map((student, i) => task(student, offset + i)),
      )),
    );
  }
  const failures = results.filter((entry) => entry.status === "rejected");
  if (failures.length) {
    const codes = failures.map(
      ({ reason }) => reason?.cause?.code || reason?.code || reason?.name,
    );
    console.error("Unsuccessful requests", {
      count: failures.length,
      causes: [...new Set(codes)],
    });
    throw failures[0].reason;
  }
}

function checkTally(view, answered) {
  assert.equal(view.participants, size);
  assert.equal(view.answered, answered);
  const counts = [0, 0, 0];
  if (answered) for (const student of participants) counts[student.choice]++;
  assert.deepEqual(view.counts, counts);
}

if (tickets) await join(randomUUID(), 403);
await all(async (student, index) => {
  const { participantToken, room: view } = await join(
    student.clientId,
    201,
    start.room.tickets?.[index],
  );
  assert.equal(view.role, "participant");
  assert.ok(!("tickets" in view));
  assert.equal(view.isCorrect, undefined);
  assert.equal(view.question.correct, undefined);
  assert.equal(view.ownChoice, null);
  student.token = participantToken;
});
assert.equal(new Set(participants.map((s) => s.token)).size, size);
await join(randomUUID(), 429);
checkTally(await request(room, instructor), 0);
if (tickets) {
  await all(({ token }) =>
    request("media/read", {
      scope: "slides",
      body: { id: mediaID, room: start.code, token },
    }),
  );
}
await all((student) => answer(student, 1));
checkTally(await request(room, instructor), size);

// A second tab shares the participant's slot even at capacity.
await all(async (student) => {
  const result = await join(student.clientId);
  assert.ok(result.participantToken === student.token);
  assert.equal(result.room.ownChoice, student.choice);
});
await all(async (student) => {
  student.choice = (student.choice + 1) % 3;
  const view = await answer(student, 1);
  assert.equal(view.counts, undefined);
  assert.equal(view.correct, undefined);
  assert.equal(view.ownChoice, student.choice);
});
const first = await action({ round: 1, action: "reveal" });
checkTally(first, size);
assert.equal(first.correct, 0);
const firstChoices = participants.map((p) => p.choice).sort();
await request(room + "/results", { token: participants[0].token, status: 403 });
await all(async (student) => {
  const view = await request(room, { token: student.token });
  assert.equal(view.ownChoice, student.choice);
  assert.equal(view.phase, "revealed");
  checkTally(view, size);
});
await answer(participants[0], 1, 409);
const next = await action({
  round: 1,
  action: "next",
  questionId: tickets ? "spring" : "measure-symmetry",
});
checkTally(next, 0);
assert.equal(next.round, 2);
if (tickets) {
  // The illustration belonged to round one, even for an admitted student.
  await request("media/read", {
    scope: "slides",
    body: { id: mediaID, room: start.code, token: participants[0].token },
    status: 404,
  });
}
await answer(participants[0], 1, 409);
await all(async (student) => {
  const view = await request(room, { token: student.token });
  assert.equal(view.ownChoice, null);
  assert.equal(view.correct, undefined);
  assert.equal(view.round, 2);
  assert.equal(view.answered, 0);
});
await all(async (student) => {
  student.choice = 2;
  await answer(student, 2);
});
const last = await action({ round: 2, action: "reveal" });
checkTally(last, size);
assert.equal(last.correct, 2);
const results = await request(room + "/results", instructor);
assert.equal(results.people.length, size);
assert.equal(results.rounds.length, 2);
assert.deepEqual(results.rounds[0].answers.slice().sort(), firstChoices);
assert.deepEqual(results.rounds[1].answers, Array(size).fill(2));
assert.deepEqual(
  results.people.map((p) => p.number),
  Array.from({ length: size }, (_, i) => i + 1),
);
if (tickets) {
  assert.equal(new Set(results.people.map((p) => p.ticket)).size, size);
  for (const [index, p] of results.people.entries()) {
    assert.equal(results.rounds[0].answers[index], p.ticket % 3);
  }
}
assert.ok(
  !/teacherToken|participantToken|clientId|[0-9a-f]{64}/i.test(
    JSON.stringify(results),
  ),
);
timings.sort((a, b) => a - b);
const p95 = timings[Math.ceil(timings.length * 0.95) - 1];
console.log(
  JSON.stringify({
    access: tickets ? "lecture-tickets" : "workshop",
    participants: size,
    batch,
    round1: first.counts,
    round2: last.counts,
    successful: timings.length,
    gifDownloads: tickets ? size : 0,
    expectedRejections: tickets ? 6 : 4,
    p95ms: Math.ceil(p95),
    maxMs: Math.ceil(timings.at(-1)),
  }),
);
