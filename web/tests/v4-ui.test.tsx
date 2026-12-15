import { after, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act } from "react";
const dom = new JSDOM('<!doctype html><div id="root"></div>', {
  url: "http://localhost/",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  location: dom.window.location,
  history: dom.window.history,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  MutationObserver: dom.window.MutationObserver,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  cancelAnimationFrame: () => {},
  sessionStorage: dom.window.sessionStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.assign(dom.window.HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) {
    this.open = true;
  },
  close(this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new dom.window.Event("close"));
  },
});
const { createRoot } = await import("react-dom/client");
const { Notices } = await import("../src/platform/Notices");
const { Practice } = await import("../src/platform/Practice");
const { AssistantPanel, HostSessionContext } =
  await import("../src/platform/AssistantPanel");
const { topicContext } = await import("../src/platform/assistantContext");
const { quizById } = await import("../private/quizData");
const root = createRoot(document.getElementById("root")!);
after(async () => {
  await act(async () => root.unmount());
  dom.window.close();
});
const button = (s: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent === s)!;
async function click(el: Element) {
  assert.ok(el);
  await act(async () =>
    el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })),
  );
}
async function question(value: string) {
  const el = document.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      dom.window.HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(el, value);
    el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}
test("slide quiz shows explanations only after submit and supports a full reset", async (ctx) => {
  const quiz = quizById("polarizers")!;
  const pages: string[] = [];
  let attempt = 0;
  ctx.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      const data = JSON.parse(String(options.body ?? "{}"));
      if (url.endsWith("/status")) return Response.json({ available: false });
      if (url.endsWith("/start"))
        return Response.json({
          token: String(++attempt),
          revision: 1,
          seen: {},
          checked: [],
          deck: {
            kind: "test",
            title: quiz.title,
            feedback: "end",
            slides: quiz.questions.map((q) => ({
              id: q.id,
              kind: "question",
              title: "",
              options: q.options.map(() => ""),
            })),
          },
        });
      assert.equal(data.token, String(attempt));
      if (url.endsWith("/page")) {
        pages.push(data.slideId);
        const q = quiz.questions.find((q) => q.id === data.slideId)!;
        return Response.json({
          kind: "question",
          id: q.id,
          title: q.prompt,
          options: q.options,
        });
      }
      assert.ok(url.endsWith("/attempt"));
      assert.equal(data.answers.length, quiz.questions.length);
      return Response.json(
        quiz.questions.map((q) => ({
          slideId: q.id,
          isCorrect: data.answers.some(
            (a: { slideId: string; choice: number }) =>
              a.slideId === q.id && a.choice === q.correct,
          ),
          answer: q.correct,
          explanation: q.explanation,
        })),
      );
    },
  );

  await act(async () => root.render(<Practice id="polarizers" />));
  assert.equal(button("Проверить ответы"), undefined);
  assert.equal(document.querySelectorAll(".quiz-explanation").length, 0);
  assert.equal(attempt, 0);
  assert.equal(pages.length, 0);
  await click(button("Начать тест"));
  assert.equal(
    document.querySelector('select[aria-label="Когда показывать разбор"]'),
    null,
  );
  for (const [i, q] of quiz.questions.entries()) {
    if (i > 0) await click(button("Далее"));
    assert.deepEqual(
      pages,
      quiz.questions.slice(0, i + 1).map((q) => q.id),
    );
    await click(
      document.querySelector(`input[name="${q.id}"][value="${q.correct}"]`)!,
    );
    assert.equal(document.querySelectorAll(".quiz-explanation").length, 0);
  }
  assert.equal(button("Проверить ответы"), undefined);
  await click(button("Завершить тест"));
  assert.equal(button("Проверить ответы").disabled, false);
  await click(button("Проверить ответы"));
  assert.match(document.body.textContent!, /Верно 3 из 3/);
  assert.equal(document.querySelectorAll(".quiz-explanation").length, 3);
  await click(button("Пройти ещё раз"));
  assert.equal(document.querySelectorAll("input:checked").length, 0);
  assert.equal(attempt, 2);
  assert.equal(button("Проверить ответы"), undefined);
});
test("assistant exposes context but cannot pretend to answer without a connected service", async () => {
  window.WAVE2D_CONFIG = {};
  await act(async () =>
    root.render(
      <AssistantPanel key="off" getContext={() => topicContext(12)} />,
    ),
  );
  await click(button("ИИ-помощник"));
  await question("Как работает поляризатор?");
  assert.equal(button("Отправить вопрос").disabled, true);
  assert.match(document.body.textContent!, /ещё не подключён/);
  assert.match(document.querySelector("pre")!.textContent!, /"version": 2/);
});
test("assistant sends the snapshot, renders safe Markdown and equations, and ignores a late reply", async () => {
  let payload: any, token: string | undefined, resolve!: (v: string) => void;
  window.WAVE2D_CONFIG = { assistant: true };
  window.wave2dHost = {
    ask: async (input: any, t?: string) => {
      payload = input;
      token = t;
      return new Promise<string>((r) => {
        resolve = r;
      });
    },
  } as any;
  await act(async () =>
    root.render(
      <HostSessionContext.Provider
        value={{ user: null, csrfToken: "test-csrf" }}
      >
        <AssistantPanel key="on" getContext={() => topicContext(12)} />
      </HostSessionContext.Provider>,
    ),
  );
  await click(button("ИИ-помощник"));
  await question("Почему уменьшается интенсивность?");
  assert.equal(button("Отправить вопрос").disabled, false);
  await click(button("Отправить вопрос"));
  assert.equal(token, "test-csrf");
  assert.equal(payload.snapshot.topicId, 12);
  assert.deepEqual(JSON.parse(payload.context), payload.snapshot);
  await act(async () =>
    resolve(
      [
        "### Результат",
        "",
        String.raw`**Волна** описывается $\psi(x)$ и \(k=2\pi/\lambda\).`,
        "",
        String.raw`\[\rho(x)=|\psi(x)|^2\]`,
        "",
        "$$",
        "E_n = n^2 E_1",
        "$$",
        "",
        "- Одна строка списка",
        "- Значения $5 и $10",
        "",
        "~~~text",
        "$x^2$",
        "~~~",
        "",
        "<script>alert(1)</script>",
        "",
        "[unsafe](javascript:alert%281%29)",
      ].join("\n"),
    ),
  );
  const reply = document.querySelector(
    ".assistant-answer .markdown-with-math",
  )!;
  assert.equal(reply.querySelector("h3")?.textContent, "Результат");
  assert.equal(reply.querySelector("strong")?.textContent, "Волна");
  assert.equal(reply.querySelectorAll("li").length, 2);
  assert.equal(reply.querySelectorAll(".katex-mathml math").length, 4);
  assert.equal(reply.querySelectorAll(".katex-display").length, 2);
  assert.equal(reply.querySelector("pre code")?.textContent?.trim(), "$x^2$");
  assert.match(reply.textContent!, /\$5 и \$10/);
  assert.match(reply.textContent!, /<script>/);
  assert.equal(reply.querySelector("script, a[href^='javascript:']"), null);
  await click(button("Отправить вопрос"));
  await click(button("Закрыть"));
  await act(async () => resolve("late answer"));
  await click(button("ИИ-помощник"));
  assert.ok(!document.body.textContent!.includes("late answer"));
});
test("assistant failure stays an error and allows retry", async () => {
  window.wave2dHost = {
    ask: async () => {
      throw new Error("Тест: сервис недоступен");
    },
  } as any;
  await act(async () =>
    root.render(
      <>
        <Notices />
        <AssistantPanel key="failed" getContext={() => topicContext(14)} />
      </>,
    ),
  );
  await click(button("ИИ-помощник"));
  await question("Что показывает плотность?");
  await click(button("Отправить вопрос"));
  assert.match(
    document.querySelector('[role="alert"]')!.textContent!,
    /сервис недоступен/,
  );
  assert.equal(document.querySelector(".assistant-answer"), null);
  assert.equal(button("Отправить вопрос").disabled, false);
  delete window.wave2dHost;
  window.WAVE2D_CONFIG = {};
});
