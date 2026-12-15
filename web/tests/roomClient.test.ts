import test from "node:test";
import assert from "node:assert/strict";
import { RoomError, roomRequest } from "../src/platform/classroomClient";

// This Node test file runs in its own process. Mirror the URL of a lecture
// mounted below a path prefix without opening real sockets.
Object.defineProperty(globalThis, "location", {
  value: new URL("https://course.example/wave2d/#classroom/ABCDEF"),
  configurable: true,
});
const join = "/rooms/ABCDEF/join";
const options = {
  lecture: true,
  body: { clientId: "same-seat-after-drop-0001", ticket: "123456789ABC" },
};

test("a secure course checks the configured room URL before sending any data", async (t) => {
  const config = { classroomApiBase: "" };
  Object.defineProperty(globalThis, "window", {
    value: { WAVE2D_CONFIG: config },
    configurable: true,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
  });
  const calls = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init: RequestInit) => {
      assert.equal(url, "https://rooms.example/api/classroom/status");
      assert.equal(init.redirect, "error");
      assert.equal(init.credentials, "same-origin");
      return Response.json({ available: true });
    },
  );
  for (const bad of [
    "http://rooms.example/api/classroom",
    "wss://rooms.example/api/classroom",
    "https://invalid:port",
    "https://user@rooms.example/",
    "https://rooms.example/?query",
    "https://rooms.example/#fragment",
  ]) {
    config.classroomApiBase = bad;
    await assert.rejects(roomRequest("/status"), { name: "Error", status: 0 });
  }
  assert.equal(calls.mock.callCount(), 0);
  config.classroomApiBase = "https://rooms.example/api/classroom/";
  assert.deepEqual(await roomRequest("/status"), { available: true });
  assert.equal(calls.mock.callCount(), 1);
});

test("a dropped connection and an interrupted 201 body reclaim exactly the same ticket", async (t) => {
  const bodies: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://course.example/wave2d/api/classroom" + join);
    bodies.push(init.body);
    if (bodies.length === 1) throw new TypeError("disconnected before sending");
    if (bodies.length === 2)
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new TypeError("interrupted after headers"));
          },
        }),
        { status: 201 },
      );
    return Response.json({ participantToken: "original" }, { status: 201 });
  });
  assert.deepEqual(await roomRequest(join, options), {
    participantToken: "original",
  });
  assert.deepEqual(bodies, Array(3).fill(JSON.stringify(options.body)));
});

test("no replay of votes, commands, rejected entry or a cancelled join", async (t) => {
  const stop = new AbortController();
  let cancelling = false;
  const calls = t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.endsWith("/join") && !cancelling)
      return Response.json({ error: "Нет мест" }, { status: 429 });
    if (url.endsWith("/join")) stop.abort();
    throw new TypeError("offline");
  });
  for (const verb of ["answer", "action"]) {
    await assert.rejects(
      roomRequest("/rooms/ABCDEF/" + verb, options),
      RoomError,
    );
  }
  assert.equal(calls.mock.callCount(), 2);
  await assert.rejects(roomRequest(join, options), { status: 429 });
  assert.equal(calls.mock.callCount(), 3);
  cancelling = true;
  await assert.rejects(roomRequest(join, { ...options, signal: stop.signal }));
  assert.equal(calls.mock.callCount(), 4);
});
