import { LecturePoll } from "./LecturePoll";
import { lazy, Suspense, useEffect, useState } from "react";
import { course } from "./course";
import { experimentById } from "./models";
import { ExperimentPanel } from "./ExperimentPanel";
import { MathBlock } from "./MathBlock";
import { teachingSteps } from "./teaching";
import { MotionScene } from "./MotionScene";
import { LessonFigure, visualFor } from "./LessonFigure";
import { WorkshopScene } from "./WorkshopScene";
import type { SceneIndex } from "../content/en";
const Quantum = lazy(() =>
  import("../SchrodingerLecture").then((m) => ({
    default: m.SchrodingerLecture,
  })),
);
const Atomic = lazy(() =>
  import("../atomic/AtomicLecture").then((m) => ({ default: m.AtomicLecture })),
);
const Polar = lazy(() =>
  import("../polarization/PolarizationLecture").then((m) => ({
    default: m.PolarizationLecture,
  })),
);
export function LectureShow({
  id,
  step,
  poll = false,
}: {
  id: number;
  step: number;
  poll?: boolean;
}) {
  const lesson = course.find((l) => l.id === id),
    steps = teachingSteps[id] ?? [];
  const [message, setMessage] = useState(""),
    [answer, setAnswer] = useState(false),
    [copy, setCopy] = useState(false);
  const current = Math.max(
      0,
      Math.min(steps.length - 1, Number.isFinite(step) ? Math.floor(step) : 0),
    ),
    data = steps[current];
  const navigate = (n: number) => {
    window.location.hash = `show/${id}/${Math.max(0, Math.min(steps.length - 1, n))}${poll ? "?poll=1" : ""}`;
  };
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setMessage(
        "Полноэкранный режим недоступен. Режим показа уже занимает всё окно.",
      );
    }
  };
  useEffect(() => {
    setAnswer(false);
    setCopy(false);
    const key = (e: KeyboardEvent) => {
      if (
        (e.target instanceof Element && e.target.closest("dialog")) ||
        document.querySelector("dialog[open]") ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        navigate(current + 1);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        navigate(current - 1);
      }
      if (e.code === "KeyF") {
        e.preventDefault();
        void fullscreen();
      }
      if (e.key === "Home") navigate(0);
      if (e.key === "End") navigate(steps.length - 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [id, current, steps.length, poll]);
  if (!lesson || !data)
    return (
      <div className="empty-state">
        <h1>Лекция не найдена</h1>
        <a href="#course">Открыть курс</a>
      </div>
    );
  return (
    <div className="projector">
      <header className="projector-header">
        <a href={`#lecture/${id}`}>К лекции</a>
        <span>{lesson.title}</span>
        {poll && <LecturePoll id={id} />}
        <button className="button" onClick={() => void fullscreen()}>
          Полный экран · F
        </button>
      </header>
      <section
        className={`projector-stage step-${data.kind}`}
        key={`${id}/${current}`}
      >
        <div className="step-heading">
          <span className="eyebrow">
            Тема {id} · {current + 1} / {steps.length}
          </span>
          <h1>{data.title}</h1>
        </div>
        {data.kind === "text" && (
          <>
            <div className="concept-tabs">
              <button
                className="button"
                aria-pressed={!copy}
                onClick={() => setCopy(false)}
              >
                Иллюстрация
              </button>
              <button
                className="button"
                aria-pressed={copy}
                onClick={() => setCopy(true)}
              >
                Пояснение
              </button>
            </div>
            <div className={`concept-layout ${copy ? "show-copy" : ""}`}>
              <LessonFigure kind={data.visual ?? visualFor(id)} compact />
              <div className="concept-copy">
                <p>{data.text}</p>
                {data.formula && <MathBlock value={data.formula} />}
              </div>
            </div>
          </>
        )}
        {data.kind === "question" && (
          <div className="step-reading">
            <button
              className="button primary"
              onClick={() => setAnswer((v) => !v)}
            >
              {answer ? "Скрыть ответ" : "Показать ответ"}
            </button>
            {answer && <p>{data.answer}</p>}
          </div>
        )}
        {data.kind === "scene" && (
          <>
            <MathBlock value={data.formula!} />
            <div className="scene-player">
              <Suspense fallback={<p role="status">Загрузка сцены…</p>}>
                {data.family === "quantum" ? (
                  <Quantum scene={data.index as SceneIndex} />
                ) : data.family === "atomic" ? (
                  <Atomic scene={data.index} />
                ) : (
                  <Polar controlledScene={data.index as SceneIndex} />
                )}
              </Suspense>
            </div>
          </>
        )}
        {data.kind === "experiment" && (
          <div className="show-experiment">
            <ExperimentPanel
              experiment={experimentById(data.experiment)!}
              compact
              presentation
            />
          </div>
        )}
        {data.kind === "motion" && <MotionScene kind={data.motion} />}
        {data.kind === "workshop" && (
          <WorkshopScene id={data.workshop} presentation />
        )}
      </section>
      <footer className="projector-footer">
        <button
          className="button"
          disabled={current === 0}
          onClick={() => navigate(current - 1)}
        >
          Назад
        </button>
        <label className="step-select">
          <span className="sr-only">Этап лекции</span>
          <select
            aria-label="Этап лекции"
            value={current}
            onChange={(e) => navigate(+e.target.value)}
          >
            {steps.map((s, i) => (
              <option key={s.id} value={i}>
                {i + 1}. {s.title}
              </option>
            ))}
          </select>
        </label>
        {current < steps.length - 1 ? (
          <button
            className="button primary"
            onClick={() => navigate(current + 1)}
          >
            Далее
          </button>
        ) : (
          <a
            className="button primary"
            href={
              id < 16 ? `#show/${id + 1}/0${poll ? "?poll=1" : ""}` : "#course"
            }
          >
            {id < 16 ? "Следующая лекция" : "К курсу"}
          </a>
        )}
      </footer>
      <div className="show-shortcuts">
        ← → этапы · Пробел пауза · R сброс · F полный экран
        {message && <span role="status"> · {message}</span>}
      </div>
    </div>
  );
}
