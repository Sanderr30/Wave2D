// Launch the built standalone site and a local, disposable provider. No real API key.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("../", import.meta.url));
const lectures = await mkdtemp(join(tmpdir(), "wave2d-study-"));
const secret = randomUUID();
const requests = [];
const model = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  requests.push({
    url: req.url,
    authorized: req.headers.authorization === "Bearer " + secret,
    body,
  });
  const message = body.messages[1].content;
  let content = "Ответ локального стенда";
  if (message.includes("Индекс курса")) content = JSON.stringify({ ids: [1] });
  if (message.includes("три новых вопроса"))
    content = JSON.stringify({
      questions: [0, 1, 2].map((n) => ({
        prompt: "Контроль " + n,
        options: ["А", "Б", "В"],
        correct: n,
        explanation: "Тестовый ответ",
      })),
    });
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
});
async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}
async function stop(server) {
  const closed = once(server, "close");
  server.close();
  await closed;
}
try {
  const upstream =
    "http://127.0.0.1:" + (await listen(model)) + "/test/v1/chat/completions";
  for (const mode of [
    "off",
    "invalid",
    "json_schema",
    "json_object",
    "prompt",
  ]) {
    const guard = createServer();
    const port = await listen(guard);
    await stop(guard);
    const api = "http://127.0.0.1:" + port;
    const disabled = mode === "off" || mode === "invalid";
    const child = spawn(
      disabled ? "./web/scripts/start-defense.sh" : "./start-defense.sh",
      [],
      {
        cwd: root,
        stdio: "ignore",
        env: {
          PATH: process.env.PATH,
          HOST: "127.0.0.1",
          PORT: String(port),
          WAVE2D_SLIDES_DIR: lectures,
          OPENROUTER_API_KEY: "obsolete",
          OPENROUTER_MODEL: "obsolete",
          WAVE2D_AI_PROVIDER: mode === "off" ? "off" : "compatible",
          WAVE2D_AI_KEY: secret,
          WAVE2D_AI_MODEL: "local-physics",
          WAVE2D_AI_URL: upstream,
          WAVE2D_AI_FORMAT: mode === "off" ? "json_schema" : mode,
        },
      },
    );
    const done = once(child, "exit");
    try {
      const get = (path, body) =>
        fetch(api + path, {
          method: body ? "POST" : "GET",
          redirect: "error",
          signal: AbortSignal.timeout(4000),
          headers: { Origin: api, "Content-Type": "application/json" },
          body: body && JSON.stringify(body),
        });
      let ready = false;
      for (let i = 0; i < 80 && child.exitCode === null; i++) {
        try {
          if ((await get("/")).ok) {
            ready = true;
            break;
          }
        } catch {
          /* starting */
        }
        await delay(50);
      }
      assert.ok(
        ready,
        "Build bin/wave2d and web/dist before checking providers.",
      );
      const status = await (await get("/api/study/status")).json();
      assert.deepEqual(status, {
        available: !disabled,
        searchAvailable: !disabled,
      });
      assert.equal(
        (await (await get("/api/slides/status")).json()).enabled,
        true,
      );
      assert.equal(
        (await (await get("/api/classroom/status")).json()).available,
        true,
      );
      const answer = await get("/api/study/ask", {
        question: "Проверка",
        context: { version: 2 },
      });
      if (disabled) {
        assert.equal(answer.status, 503);
        assert.equal(requests.length, 0);
      } else {
        assert.equal((await answer.json()).answer, "Ответ локального стенда");
        const result = await (
          await get("/api/study/search", { query: "Свет" })
        ).json();
        assert.equal(result.results.length, 1);
        const quiz = await (
          await get("/api/study/quiz", { topic: "polarizers" })
        ).json();
        assert.equal(quiz.questions.length, 3);
        assert.equal(requests.length, 3);
        for (const [index, req] of requests.entries()) {
          assert.equal(req.url, "/test/v1/chat/completions");
          assert.ok(req.authorized);
          assert.equal(req.body.model, "local-physics");
          assert.equal(req.body.provider, undefined);
          assert.ok(req.body.max_tokens > 0);
          assert.equal(
            req.body.response_format?.type,
            index === 0 || mode === "prompt" ? undefined : mode,
          );
        }
        requests.length = 0;
      }
      console.log("Standalone provider check passed", mode);
    } finally {
      child.kill("SIGTERM");
      await done;
    }
  }
} finally {
  if (model.listening) await stop(model);
  await rm(lectures, { force: true, recursive: true });
}
