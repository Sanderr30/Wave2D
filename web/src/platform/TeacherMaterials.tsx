import { demoHeaders } from "./host";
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
        const response = await fetch("./api/slides/editor-legacy", {
          signal: controller.signal,
          credentials: "same-origin",
          headers: demoHeaders(),
          redirect: "error",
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
  if (!book) return page === "teacher" ? <p>Загружаем материалы…</p> : null;
  if (book.error)
    return <p role="alert">Не удалось открыть сборник. {book.error}</p>;
  if (id) {
    const lesson = book.lessons.find((l) => l.id === id);
    return (
      <>
        <a className="text-button" href="#teacher">
          ← Сборник
        </a>
        {lesson ? (
          <Lesson key={lesson.id} lesson={lesson} />
        ) : (
          <h1>Материал не найден</h1>
        )}
      </>
    );
  }
  const visible = book.lessons;
  if (!visible.length) return null;
  return (
    <section className="teacher-index">
      <h1>Архив занятий</h1>
      <div className="practice-grid">
        {visible.map((l) => (
          <a className="practice-card" key={l.id} href={"#teacher/" + l.id}>
            <span className="eyebrow">
              {l.text ? "ЛЕКЦИЯ" : "ТЕСТ"} · ВОПРОСОВ {l.questions.length}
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
          <QuizForm quiz={lesson} />
        </section>
      )}
    </article>
  );
}
