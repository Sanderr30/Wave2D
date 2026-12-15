import { useEffect, useRef, useState } from "react";
import { quizById, gradeQuiz, type QuizSet } from "./quizData";
import { generatePractice, useStudyAvailable } from "./study";
import { Show } from "./slides/Show";
import { quizDeck } from "./slides/templates";
import { problem, readDeck } from "./slides/deck";
import { MaterialList } from "./slides/MaterialList";
import { catalog, courseHref, fromCourse, withCourse } from "./slides/courses";
import { usePublic } from "./slides/publicData";
import type { Meta } from "./slides/deck";

export function QuizForm({
  quiz,
  href,
  topic,
}: {
  quiz: Pick<QuizSet, "questions">;
  href?: string;
  topic?: number;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>({}),
    [submitted, setSubmitted] = useState(false);
  const result = gradeQuiz(quiz, answers);
  const form = useRef<HTMLFormElement>(null);
  const review = useRef(false);
  useEffect(() => {
    if (!review.current) return;
    review.current = false;
    // Review from the first mistake. A fresh attempt starts at the top.
    const first = submitted
      ? form.current?.querySelector(".is-incorrect")?.closest("fieldset")
      : null;
    const target = first ?? form.current?.querySelector("fieldset");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "start" });
  }, [submitted]);
  return (
    <>
      {href && (
        <a className="button" href={href}>
          Открыть опыт
        </a>
      )}
      <form
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!submitted && result.complete) {
            review.current = true;
            setSubmitted(true);
          }
        }}
      >
        {quiz.questions.map((q, index) => (
          <fieldset
            className="quiz-question"
            key={q.id}
            disabled={submitted}
            tabIndex={-1}
          >
            <legend>
              <span>{index + 1}</span>
              {q.prompt}
            </legend>
            {q.options.map((option, i) => (
              <label
                key={i}
                className={`quiz-choice ${submitted && i === q.correct ? "is-correct" : ""} ${submitted && answers[q.id] === i && i !== q.correct ? "is-incorrect" : ""}`}
              >
                <input
                  type="radio"
                  name={q.id}
                  value={i}
                  checked={answers[q.id] === i}
                  onChange={() => setAnswers((a) => ({ ...a, [q.id]: i }))}
                />
                <span>{option}</span>
              </label>
            ))}
            {submitted && (
              <div className="quiz-explanation">
                <strong>
                  {answers[q.id] === q.correct
                    ? "Верно."
                    : "Верный ответ: " + q.options[q.correct] + "."}
                </strong>
                <p>{q.explanation}</p>
              </div>
            )}
          </fieldset>
        ))}
        <div className="practice-meta">
          <span role="status">
            {submitted
              ? `Верно ${result.correct} из ${result.total}`
              : `Отвечено ${result.answered} из ${result.total}`}
          </span>
          {submitted ? (
            <button
              className="button primary"
              type="button"
              onClick={() => {
                review.current = true;
                setSubmitted(false);
                setAnswers({});
              }}
            >
              Пройти ещё раз
            </button>
          ) : (
            <button className="button primary" disabled={!result.complete}>
              Проверить ответы
            </button>
          )}
        </div>
        {topic && (
          <a className="button" href={`#lecture/${topic}`}>
            Вернуться к объяснению
          </a>
        )}
      </form>
    </>
  );
}
function PracticeSet({ original }: { original: QuizSet }) {
  const available = useStudyAvailable();
  const pending = useRef<AbortController | null>(null);
  const [attempt, setAttempt] = useState({ quiz: original, generation: 0 }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => () => pending.current?.abort(), []);
  const generate = async () => {
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const questions = await generatePractice(original.id, controller.signal);
      if (!controller.signal.aborted) {
        if (problem(readDeck(quizDeck({ ...original, questions }))))
          throw new Error("Не удалось проверить новый вариант.");
        setAttempt((previous) => ({
          quiz: { ...original, questions },
          generation: previous.generation + 1,
        }));
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setError(
          error instanceof Error
            ? error.message
            : "Вариант не удалось получить.",
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  const from = fromCourse();
  const back = from ? courseHref(from, "tests") : "practice";
  const deck = quizDeck(attempt.quiz);
  if (attempt.generation) deck.title += " · ИИ-вариант";
  return (
    <Show
      key={attempt.generation}
      deck={deck}
      session={attempt.generation ? undefined : "quiz." + original.id}
      close={() => {
        location.hash = back;
      }}
      exitLabel={from ? "К курсу" : "К тестам"}
      modeChoice
      tools={
        <>
          <a className="studio-link" href={withCourse(original.href, from)}>
            Открыть опыт
          </a>
          {available && (
            <button
              className="studio-link"
              disabled={busy}
              onClick={() => void generate()}
            >
              {busy ? "Готовим вопросы…" : "Сгенерировать вариант"}
            </button>
          )}
          {attempt.generation > 0 && (
            <button
              className="studio-link"
              disabled={busy}
              onClick={() => {
                setAttempt({ quiz: original, generation: 0 });
                setError("");
              }}
            >
              Вопросы из курса
            </button>
          )}
          {error && (
            <span className="slide-error" role="alert">
              {error}
            </span>
          )}
        </>
      }
    />
  );
}

export function Practice({ id }: { id?: string }) {
  const quiz = id ? quizById(id) : undefined;
  if (quiz) return <PracticeSet key={quiz.id} original={quiz} />;
  if (id)
    return (
      <>
        <h1>Такого набора вопросов нет</h1>
        <a href="#practice">Все задания</a>
      </>
    );
  return <TestLibrary />;
}
function TestLibrary() {
  const { data: decks } = usePublic<Meta[]>("public");
  const materials = catalog(decks ?? []);
  const items = [
    ...materials.filter((r) => r.kind === "practice"),
    ...materials.filter((r) => r.kind === "deck" && !!r.questions),
  ];
  return (
    <>
      <header className="catalog-heading">
        <h1>Тесты</h1>
        <a className="button primary" href="#author?new=test">
          + Новый тест
        </a>
      </header>
      <MaterialList items={items} tests />
    </>
  );
}
