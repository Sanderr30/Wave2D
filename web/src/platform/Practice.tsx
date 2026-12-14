import { useEffect, useRef, useState } from "react";
import { quizzes, quizById, gradeQuiz, type QuizSet } from "./quizData";
import { generatePractice, useStudyAvailable } from "./study";
import { CourseIndex } from "./slides/CourseIndex";

function Attempt({ quiz, generated }: { quiz: QuizSet; generated: boolean }) {
  return (
    <>
      <div className="page-eyebrow">
        <a href="#practice">Самопроверка</a>
        <span>/</span>
        <span>
          {quiz.questions.length} вопроса{generated ? " · ИИ-вариант" : ""}
        </span>
      </div>
      <h1>{quiz.title}</h1>
      <p className="page-description">
        Ответьте на вопросы, затем откройте разбор. Это тренировка, результат не
        отправляется преподавателю.
      </p>
      <QuizForm quiz={quiz} href={quiz.href} topic={quiz.topic} />
    </>
  );
}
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
  return (
    <>
      <div className="practice-meta">
        {href && (
          <a className="button" href={href}>
            Открыть опыт
          </a>
        )}
        <span role="status">
          {submitted
            ? `Верно ${result.correct} из ${result.total}`
            : `Отвечено ${result.answered} из ${result.total}`}
        </span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (result.complete) setSubmitted(true);
        }}
      >
        {quiz.questions.map((q, index) => (
          <fieldset className="quiz-question" key={q.id} disabled={submitted}>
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
        <div className="button-row">
          {submitted ? (
            <button
              className="button primary"
              type="button"
              onClick={() => {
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
          {topic && (
            <a className="button" href={`#lecture/${topic}`}>
              Вернуться к объяснению
            </a>
          )}
        </div>
        {!submitted && !result.complete && (
          <p className="quiet-note">Выберите один ответ в каждом вопросе.</p>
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
  return (
    <>
      {available && (
        <div className="practice-generation">
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => void generate()}
          >
            {busy ? "Готовим вопросы…" : "Сгенерировать вариант"}
          </button>
          {attempt.generation > 0 && (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => {
                setAttempt({ quiz: original, generation: 0 });
                setError("");
              }}
            >
              Вопросы из курса
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      <Attempt
        key={attempt.generation}
        quiz={attempt.quiz}
        generated={attempt.generation > 0}
      />
    </>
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
  return (
    <CourseIndex practice>
      <h1>Что получилось в опыте?</h1>
      <p className="page-description">
        Короткие наборы вопросов по установкам. В каждом есть объяснение ответов
        и возможность вернуться к эксперименту.
      </p>
      <div className="practice-grid">
        {quizzes.map((q) => (
          <a className="practice-card" key={q.id} href={`#practice/${q.id}`}>
            <span className="eyebrow">{q.questions.length} ВОПРОСА</span>
            <h2>{q.title}</h2>
            <p>Предсказание, зависимость величин и условия модели.</p>
          </a>
        ))}
      </div>
    </CourseIndex>
  );
}
