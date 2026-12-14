import { useEffect, useState } from "react";
import { experimentById } from "./models";
import { ExperimentPanel } from "./ExperimentPanel";
import { MarkdownWithMath } from "./MarkdownWithMath";
import { QuizForm } from "./Practice";
import { parseLessons, type TeacherLesson } from "./teacherLessons";
import "./teacher.css";

type Collection = { lessons: TeacherLesson[]; error?: string };

export function TeacherMaterials({ page, id }: { page: string; id?: string }) {
  const [book, setBook] = useState<Collection>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("./teacher/lessons.json", {
          signal: controller.signal,
          credentials: "omit",
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Сборник не загружен.");
        const lessons = parseLessons(await response.text());
        if (!controller.signal.aborted) setBook({ lessons });
      } catch (e) {
        if (!controller.signal.aborted)
          setBook({ lessons: [], error: (e as Error).message });
      }
    }
    void load();
    return () => controller.abort();
  }, []);
  if (!book) return page === "teacher" ? <p>Загружаем занятия…</p> : null;
  if (book.error)
    return <p role="alert">Материалы преподавателя недоступны. {book.error}</p>;
  if (page === "teacher") {
    const lesson = book.lessons.find((l) => l.id === id);
    return (
      <>
        <a className="text-button" href="#program">
          ← Программа курса
        </a>
        {lesson ? (
          <Lesson key={lesson.id} lesson={lesson} />
        ) : (
          <h1>Занятие не найдено</h1>
        )}
      </>
    );
  }
  const visible = book.lessons.filter(
    (l) => page !== "practice" || l.questions.length,
  );
  if (!visible.length) return null;
  return (
    <section className="teacher-index">
      <h2>Материалы преподавателя</h2>
      <div className="practice-grid">
        {visible.map((l) => (
          <a className="practice-card" key={l.id} href={"#teacher/" + l.id}>
            <span className="eyebrow">
              {l.text ? "ЗАНЯТИЕ" : "САМОПРОВЕРКА"} · ВОПРОСОВ{" "}
              {l.questions.length}
            </span>
            <h3>{l.title}</h3>
            {l.experiment && <p>{experimentById(l.experiment)?.title}</p>}
          </a>
        ))}
      </div>
    </section>
  );
}

function Lesson({ lesson }: { lesson: TeacherLesson }) {
  const model = experimentById(lesson.experiment);
  return (
    <article className="teacher-lesson">
      <h1>{lesson.title}</h1>
      {lesson.text && <MarkdownWithMath text={lesson.text} />}
      {model && (
        <>
          <h2>{model.title}</h2>
          <ExperimentPanel compact experiment={model} />
        </>
      )}
      {lesson.questions.length > 0 && (
        <section>
          <h2>Самопроверка</h2>
          <p className="subtle">
            Ответы проверяются в браузере. Результат видите только вы.
          </p>
          <QuizForm quiz={lesson} />
        </section>
      )}
    </article>
  );
}
