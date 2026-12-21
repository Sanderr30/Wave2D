import { Feedback } from "../Notices";
import { profileKey } from "../host";
import { InlineMath } from "../MarkdownWithMath";
import { useEffect, useState, type ReactNode } from "react";
import { hasQuestion, questionPrompt, type Slide, type Deck } from "./deck";
import { SlideError, slidesAPI } from "./storage";
export type Source = {
  id: string;
  revision: number;
  token: string;
  path: string;
  checked: (Result & { choice: number })[];
};
type Result = {
  slideId: string;
  isCorrect: boolean;
  answer?: number;
  explanation?: string;
};
type Choices = Record<string, number>;

type ResultsById = Record<string, Result>;
// Persist choices and question IDs, never a score or an answer key. A reload
// obtains fresh grades from the same authority as the original attempt.
function restore(key: string, deck: Deck) {
  const empty = {
    choices: Object.create(null) as Choices,
    feedback: deck.feedback ?? "end",
    submitted: [] as Slide[],
    position: 0,
    summary: false,
    finishing: false,
  };
  if (!key) return empty;
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!stored) return empty;
    for (const s of deck.slides) {
      if (!hasQuestion(s)) continue;
      const choice = stored.choices?.[s.id];
      if (
        Number.isInteger(choice) &&
        choice >= 0 &&
        choice < s.options!.length
      ) {
        empty.choices[s.id] = choice;
        if (Array.isArray(stored.submitted) && stored.submitted.includes(s.id))
          empty.submitted.push(s);
      }
    }
    empty.position = Math.max(
      0,
      deck.slides.findIndex((s) => s.id === stored.slide),
    );
    empty.summary = stored.summary === true;
    empty.finishing =
      stored.finishing === true &&
      empty.feedback === "end" &&
      !empty.submitted.length &&
      deck.slides.every(
        (s) => !hasQuestion(s) || Number.isInteger(empty.choices[s.id]),
      );
  } catch {
    /* Storage may be disabled or damaged. */
  }
  return empty;
}
async function grades(
  pages: Slide[],
  choices: Choices,
  source?: Source,
  all = false,
) {
  const answers = pages.map((s) => ({ slideId: s.id, choice: choices[s.id] }));
  let response: Result[] = [];
  if (source) {
    const base = source.path;
    const token = source.token;
    const revision = source.revision;
    if (all)
      response = await slidesAPI<Result[]>(base + "/attempt", {
        token,
        revision,
        answers,
      });
    else
      for (const answer of answers)
        response.push(
          await slidesAPI<Result>(base + "/check", {
            token,
            revision,
            ...answer,
          }),
        );
  } else {
    response = pages.map((s) => ({
      slideId: s.id,
      isCorrect: choices[s.id] === s.correct,
      answer: s.correct,
      explanation: s.explanation,
    }));
  }
  if (
    !Array.isArray(response) ||
    response.length !== pages.length ||
    pages.some(
      (p) =>
        !response.some(
          (r) =>
            r?.slideId === p.id &&
            typeof r.isCorrect === "boolean" &&
            (r.answer === undefined ||
              (Number.isInteger(r.answer) &&
                r.answer >= 0 &&
                r.answer < p.options!.length &&
                r.isCorrect === (choices[p.id] === r.answer))) &&
            (r.explanation === undefined || typeof r.explanation === "string"),
        ),
    )
  )
    throw new Error("Сервер не подтвердил проверку. Повторите ещё раз.");
  return Object.fromEntries(response.map((r) => [r.slideId, r]));
}
function dict<T>(...values: Record<string, T>[]): Record<string, T> {
  return Object.assign(Object.create(null), ...values);
}
export function useAttempt(deck: Deck, source?: Source, session?: string) {
  const questions = deck.slides.filter(hasQuestion);
  const storage = source
    ? "wave2d.practice.deck." +
      source.id +
      "." +
      source.revision +
      "." +
      (session ?? "slides")
    : session
      ? "wave2d.practice." + session
      : "";
  const key = storage ? profileKey(storage) : "";
  const [saved] = useState(() => {
    const restored = restore(key, deck);
    // Only the server knows whether a submission committed before a lost
    // acknowledgement. Local choices remain editable until it confirms them.
    const results = dict<Result>();
    if (source) {
      restored.submitted = [];
      for (const row of source.checked) {
        const q = questions.find((item) => item.id === row.slideId);
        if (
          !q ||
          !Number.isInteger(row.choice) ||
          row.choice < 0 ||
          row.choice >= q.options!.length
        )
          continue;
        restored.choices[q.id] = row.choice;
        results[q.id] = row;
      }
      if (
        questions.length &&
        Object.keys(results).length === questions.length &&
        restored.finishing
      ) {
        restored.summary = true;
        restored.finishing = false;
      }
    }
    return { ...restored, results };
  });
  const [choices, save] = useState(saved.choices);
  const feedback = saved.feedback;
  const [position, remember] = useState(saved.position);
  const [results, set] = useState<ResultsById>(saved.results);
  const [busy, wait] = useState(false);
  const [restoring, finish] = useState(saved.submitted.length > 0);
  const [error, warn] = useState("");
  const [summary, review] = useState(!!source && saved.summary);
  const [expired, expire] = useState(false);
  const [finishing, finishPage] = useState(saved.finishing);
  const total = questions.length;
  const answered = questions.filter((q) =>
    Number.isInteger(choices[q.id]),
  ).length;
  const graded = Object.keys(results).length;
  const finished = total > 0 && graded === total;
  const correct = Object.values(results).filter((r) => r.isCorrect).length;
  useEffect(() => {
    if (!saved.submitted.length) return;
    let live = true;
    const all = saved.submitted.length === total;
    if (saved.feedback === "end" && !all) {
      finish(false);
      return;
    }
    grades(saved.submitted, saved.choices, source, all)
      .then((report) => {
        if (live) {
          set(dict(report));
          review(all && saved.summary);
        }
      })
      .catch((e) => {
        if (live) warn(e.message);
      })
      .finally(() => {
        if (live) finish(false);
      });
    return () => {
      live = false;
    };
  }, [saved]);
  useEffect(() => {
    if (!key || !questions.length || restoring) return;
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          choices,
          feedback,
          submitted: Object.keys(results),
          summary,
          finishing,
          slide: deck.slides[position]?.id,
        }),
      );
    } catch {
      /* This attempt remains available in memory. */
    }
  }, [
    key,
    choices,
    feedback,
    results,
    summary,
    finishing,
    position,
    restoring,
  ]);
  function choose(s: Slide, choice: number) {
    if (busy || restoring || results[s.id]) return;
    save(dict(choices, { [s.id]: choice }));
    warn("");
  }
  async function grade(one?: Slide) {
    const pages = one ? [one] : questions;
    if (
      busy ||
      restoring ||
      !pages.length ||
      pages.some((p) => !Number.isInteger(choices[p.id]))
    )
      return;
    wait(true);
    warn("");
    try {
      const report = await grades(pages, choices, source, !one);
      set((prev) => dict(prev, report));
      if (!one) {
        finishPage(false);
        review(true);
      }
    } catch (e) {
      if (e instanceof SlideError && [409, 410].includes(e.status))
        expire(true);
      else warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function retry(s?: Slide) {
    const answers = dict(choices),
      report = dict(results);
    if (s) {
      delete answers[s.id];
      delete report[s.id];
    }
    save(s ? answers : dict());
    set(s ? report : dict());
    warn("");
    review(false);
    finishPage(false);
  }
  return {
    questions,
    feedback,
    choices,
    results,
    busy: busy || restoring,
    error,
    summary: summary && finished,
    finishing: finishing && total > 0 && answered === total && !finished,
    finishPage: (value: boolean) => {
      if (!value || (total > 0 && answered === total && !finished))
        finishPage(value);
    },
    total,
    answered,
    graded,
    finished,
    correct,
    choose,
    remote: !!source,
    expired,
    grade,
    retry,
    review: (value: boolean) => {
      if (!value || finished) review(value);
    },
    position,
    remember,
  };
}

export type Attempt = ReturnType<typeof useAttempt>;
export function Question({
  slide: s,
  attempt: a,
  go,
}: {
  slide: Slide;
  attempt: Attempt;
  go: (q: Slide) => void;
}) {
  const result = a.results[s.id],
    selected = a.choices[s.id];
  const immediate = s.localCheck || a.feedback === "each";
  const last = s.id === a.questions.at(-1)?.id;
  const unchecked = a.questions.find((q) => !a.results[q.id]);
  return (
    <div className="question-attempt">
      <div
        className="slide-choices"
        role="radiogroup"
        aria-label="Варианты ответа"
      >
        {s.options!.map((option, i) => (
          <label
            key={i}
            className={
              "slide-choice" +
              (result &&
              ((result.isCorrect && selected === i) || result.answer === i)
                ? " answer-key"
                : result && selected === i
                  ? " answer-error"
                  : "")
            }
          >
            <input
              type="radio"
              name={s.id}
              value={i}
              checked={selected === i}
              disabled={a.busy || !!result}
              onChange={() => a.choose(s, i)}
            />
            <span className="choice-mark" aria-hidden="true">
              {String.fromCharCode(65 + i)}
            </span>
            <span>
              <InlineMath text={option} />
            </span>
          </label>
        ))}
      </div>
      {result ? (
        <div className="slide-result" role="status">
          <strong>{result.isCorrect ? "Верно." : "Неверно."}</strong>{" "}
          {!result.isCorrect && result.answer !== undefined && (
            <span>
              Верный ответ — <InlineMath text={s.options![result.answer]} />
              .{" "}
            </span>
          )}
          <InlineMath text={result.explanation} />
          <div className="attempt-actions">
            {immediate && !a.remote && (
              <button className="studio-link" onClick={() => a.retry(s)}>
                Ещё раз
              </button>
            )}
            {!s.localCheck && a.feedback === "each" && !a.finished && (
              <span role="status">
                Проверено {a.graded} из {a.total}
              </span>
            )}
            {!s.localCheck && a.feedback === "each" && last && unchecked && (
              <button className="studio-btn" onClick={() => go(unchecked)}>
                К пропущенному вопросу
              </button>
            )}
            {!s.localCheck && a.finished && (
              <button className="studio-btn" onClick={() => a.review(true)}>
                Итоги
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="attempt-actions">
          {immediate ? (
            <button
              className="studio-btn primary"
              disabled={!Number.isInteger(selected) || a.busy}
              onClick={() => void a.grade(s)}
            >
              Проверить ответ
            </button>
          ) : (
            <>
              <span role="status">
                Отвечено {a.answered} из {a.total}
              </span>
              {a.total === a.answered && !last && (
                <button
                  className="studio-btn"
                  onClick={() => a.finishPage(true)}
                >
                  К завершению
                </button>
              )}
            </>
          )}
        </div>
      )}
      {a.error && <Feedback message={a.error} />}
    </div>
  );
}

export function FinishTest({
  attempt: a,
  go,
}: {
  attempt: Attempt;
  go: (q: Slide) => void;
}) {
  const missing = a.questions.find((q) => !Number.isInteger(a.choices[q.id]));
  return (
    <section
      className="slide-paper test-results finish-test"
      aria-label="Завершение теста"
    >
      <div className="slide-content">
        <h1 className="slide-title">Завершение теста</h1>
        <div className="finish-actions">
          <span role="status">
            Отвечено {a.answered} из {a.total}
          </span>
          {missing ? (
            <button className="studio-btn primary" onClick={() => go(missing)}>
              К пропущенному вопросу
            </button>
          ) : (
            <button
              className="studio-btn primary"
              disabled={a.busy}
              onClick={() => void a.grade()}
            >
              {a.busy ? "Проверяем…" : "Проверить ответы"}
            </button>
          )}
        </div>
        {a.error && <Feedback message={a.error} />}
        {a.questions.map((q, i) => {
          const value = a.choices[q.id];
          const answered = Number.isInteger(value);
          return (
            <button
              key={q.id}
              type="button"
              className={"review-row" + (answered ? "" : " unanswered")}
              disabled={a.busy}
              onClick={() => go(q)}
            >
              <b>
                {i + 1}. <InlineMath text={questionPrompt(q) ?? ""} />
              </b>
              <span>
                {answered ? (
                  <InlineMath text={q.options![value]} />
                ) : (
                  "Без ответа"
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
export function Results({
  attempt: a,
  go,
  reset,
  tools,
}: {
  tools?: ReactNode;
  attempt: Attempt;
  go: (q: Slide) => void;
  reset: () => void;
}) {
  return (
    <section className="slide-paper test-results" aria-label="Итоги теста">
      <div className="slide-content">
        <h1 className="slide-title">
          Верно {a.correct} из {a.total}
        </h1>
        <div className="attempt-actions">
          <button
            className="studio-btn primary"
            onClick={() => {
              a.retry();
              reset();
            }}
          >
            Пройти ещё раз
          </button>
          <button className="studio-btn" onClick={() => a.review(false)}>
            К вопросам
          </button>
          {tools}
        </div>
        {a.questions.map((q, i) => {
          const r = a.results[q.id];
          return (
            <button
              key={q.id}
              className={"review-row" + (r.isCorrect ? " right" : " wrong")}
              onClick={() => go(q)}
            >
              <b>
                {i + 1}. <InlineMath text={questionPrompt(q) ?? ""} />
              </b>
              <span>
                {r.isCorrect ? "Верно" : "Неверно"} ·{" "}
                <InlineMath text={q.options![a.choices[q.id]]} />
              </span>
              {(r.explanation || r.answer !== undefined) && (
                <span className="quiz-explanation">
                  {!r.isCorrect && r.answer !== undefined && (
                    <>
                      Верный ответ — <InlineMath text={q.options![r.answer]} />
                      .{" "}
                    </>
                  )}
                  <InlineMath text={r.explanation} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
