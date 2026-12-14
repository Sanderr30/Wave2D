import { useEffect, useRef, useState } from "react";
import { experiments, experimentById } from "./models";
import { ExperimentPanel } from "./ExperimentPanel";
import { MarkdownWithMath } from "./MarkdownWithMath";
import { QuizForm } from "./Practice";
import { download } from "./storage";
import {
  example,
  lessonLimit,
  parseLessons,
  type TeacherLesson,
} from "./teacherLessons";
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
  if (!book)
    return page === "author" || page === "teacher" ? (
      <p>Загружаем занятия…</p>
    ) : null;
  if (page === "author") return <Editor book={book} />;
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

const draftKey = "wave2d.teacher.draft.v1";

function Editor({ book }: { book: Collection }) {
  const [lessons, setLessons] = useState(book.lessons);
  const [index, setIndex] = useState(0);
  const [preview, setPreview] = useState<TeacherLesson>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [hasDraft, setHasDraft] = useState(() => {
    try {
      return Boolean(sessionStorage.getItem(draftKey));
    } catch {
      return false;
    }
  });
  const upload = useRef<HTMLInputElement>(null);
  const lesson = lessons[index];
  function update(next: TeacherLesson[], selected = index) {
    setIndex(selected);
    setLessons(next);
    setPreview(undefined);
    setMessage("");
    setError("");
  }
  function change(values: Partial<TeacherLesson>) {
    update(lessons.map((l, i) => (i === index ? { ...l, ...values } : l)));
  }
  function add(sample: boolean) {
    let n = lessons.length + 1;
    while (lessons.some((l) => l.id === "lesson-" + n)) n++;
    const id = "lesson-" + n;
    update(
      [
        ...lessons,
        sample
          ? { ...example, id }
          : { id, title: "", text: "", experiment: "", questions: [] },
      ],
      lessons.length,
    );
  }
  function validate(action: "export" | "preview" | "save") {
    setMessage("");
    setError("");
    try {
      const parsed = parseLessons(
        JSON.stringify({
          version: 1,
          lessons: action === "preview" ? [lesson] : lessons,
        }),
      );
      if (action === "preview") return setPreview(parsed[0]);
      const source = JSON.stringify({ version: 1, lessons: parsed }, null, 2);
      parseLessons(source);
      if (action === "save") {
        sessionStorage.setItem(draftKey, source);
        setHasDraft(true);
        setMessage(
          "Черновик сохранён до закрытия вкладки. Скачайте его для постоянного хранения.",
        );
      } else {
        download("lessons.json", source, "application/json");
        setMessage(
          "Скачан весь сборник. Для публикации передайте lessons.json администратору сайта.",
        );
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function restore(file?: File) {
    try {
      if (file && file.size > lessonLimit)
        throw new Error("Сборник превышает 1 МиБ.");
      const next = parseLessons(
        file ? await file.text() : (sessionStorage.getItem(draftKey) ?? ""),
      );
      if (
        lessons.length &&
        !confirm(
          "Заменить содержимое редактора? Несохранённые изменения пропадут.",
        )
      )
        return;
      update(next, 0);
      setMessage("Сборник открыт. Опубликованные материалы не изменились.");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className="teacher-editor">
      <p className="eyebrow purple">ПРЕПОДАВАТЕЛЮ</p>
      <h1>Конструктор занятий</h1>
      <p className="page-description">
        Здесь вы редактируете копию сборника. Скачайте файл перед выходом. Чтобы
        обновить курс, администратор заменяет на сайте файл
        teacher/lessons.json.
      </p>
      {book.error && (
        <p role="alert">
          {book.error} Откройте сохранённый файл, чтобы не потерять прежние
          занятия.
        </p>
      )}
      <div className="button-row">
        <button className="button" onClick={() => upload.current?.click()}>
          Открыть файл
        </button>
        <input
          hidden
          ref={upload}
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void restore(f);
            e.target.value = "";
          }}
        />
        {hasDraft && (
          <button className="button" onClick={() => void restore()}>
            Открыть черновик
          </button>
        )}
        <button className="button primary" onClick={() => validate("export")}>
          Скачать сборник
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="teacher-layout">
        <aside>
          <h2>Занятия · {lessons.length}</h2>
          {lessons.map((l, i) => (
            <button
              key={i}
              className="teacher-tab"
              aria-pressed={i === index}
              onClick={() => update(lessons, i)}
            >
              {i + 1}. {l.title || "Без названия"}
            </button>
          ))}
          <button
            className="button"
            disabled={lessons.length >= 100}
            onClick={() => add(false)}
          >
            + Новое занятие
          </button>
          <button
            className="text-button"
            disabled={lessons.length >= 100}
            onClick={() => add(true)}
          >
            Добавить пример
          </button>
        </aside>
        {!lesson ? (
          <div className="teacher-empty">
            <h2>С чего начать</h2>
            <p>
              Создайте занятие или добавьте пример про пружину. Можно оставить
              только текст лекции или собрать отдельный тест.
            </p>
          </div>
        ) : (
          <div className="teacher-fields">
            <div className="button-row">
              <button
                className="button"
                onClick={() =>
                  preview ? setPreview(undefined) : validate("preview")
                }
              >
                {preview ? "К редактированию" : "Как видит студент"}
              </button>
              <button className="button" onClick={() => validate("save")}>
                Сохранить в этой вкладке
              </button>
            </div>
            {preview ? (
              <Lesson lesson={preview} />
            ) : (
              <>
                <label>
                  Название занятия
                  <input
                    maxLength={160}
                    value={lesson.title}
                    onChange={(e) => change({ title: e.target.value })}
                  />
                </label>
                <label>
                  Адрес занятия
                  <input
                    maxLength={64}
                    value={lesson.id}
                    onChange={(e) => change({ id: e.target.value })}
                  />
                </label>
                <small>
                  Ссылка после публикации — #teacher/{lesson.id}. Сохраните
                  адрес при обновлении.
                </small>
                <label>
                  Текст лекции или условие задачи
                  <textarea
                    rows={10}
                    maxLength={50000}
                    value={lesson.text}
                    onChange={(e) => change({ text: e.target.value })}
                  />
                </label>
                <small>
                  Поддерживаются Markdown, ссылки и формулы. Например, $E = mc^2$
                  или $$F = -kx$$ на отдельной строке.
                </small>
                <label>
                  Интерактивная модель
                  <select
                    value={lesson.experiment}
                    onChange={(e) => change({ experiment: e.target.value })}
                  >
                    <option value="">Без модели</option>
                    {experiments.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.title}
                      </option>
                    ))}
                  </select>
                </label>
                <h2>Самопроверка</h2>
                {lesson.questions.map((q, i) => {
                  const edit = (values: Partial<typeof q>) =>
                    change({
                      questions: lesson.questions.map((old, j) =>
                        i === j ? { ...old, ...values } : old,
                      ),
                    });
                  return (
                    <fieldset key={i}>
                      <legend>Вопрос {i + 1}</legend>
                      <label>
                        Формулировка
                        <textarea
                          rows={2}
                          maxLength={1000}
                          value={q.prompt}
                          onChange={(e) => edit({ prompt: e.target.value })}
                        />
                      </label>
                      <p>Выберите верный ответ слева от варианта.</p>
                      {q.options.map((o, j) => (
                        <div className="teacher-option" key={j}>
                          <input
                            type="radio"
                            name={"answer-" + i}
                            aria-label={"Верный ответ " + (j + 1)}
                            checked={q.correct === j}
                            onChange={() => edit({ correct: j })}
                          />
                          <input
                            aria-label={"Вариант " + (j + 1)}
                            maxLength={500}
                            value={o}
                            onChange={(e) =>
                              edit({
                                options: q.options.map((v, k) =>
                                  k === j ? e.target.value : v,
                                ),
                              })
                            }
                          />
                        </div>
                      ))}
                      <div className="button-row">
                        <button
                          className="text-button"
                          disabled={q.options.length >= 6}
                          onClick={() => edit({ options: [...q.options, ""] })}
                        >
                          + Вариант
                        </button>
                        <button
                          className="text-button"
                          disabled={q.options.length <= 2}
                          onClick={() =>
                            edit({
                              options: q.options.slice(0, -1),
                              correct:
                                q.correct === q.options.length - 1
                                  ? -1
                                  : q.correct,
                            })
                          }
                        >
                          Убрать последний
                        </button>
                      </div>
                      <label>
                        Разбор ответа
                        <textarea
                          rows={3}
                          maxLength={2000}
                          value={q.explanation}
                          onChange={(e) =>
                            edit({ explanation: e.target.value })
                          }
                        />
                      </label>
                      <button
                        className="text-button"
                        onClick={() => {
                          if (confirm("Убрать вопрос из сборника?"))
                            change({
                              questions: lesson.questions.filter(
                                (_, j) => i !== j,
                              ),
                            });
                        }}
                      >
                        Удалить вопрос
                      </button>
                    </fieldset>
                  );
                })}
                <div className="button-row">
                  <button
                    className="button"
                    disabled={lesson.questions.length >= 30}
                    onClick={() =>
                      change({
                        questions: [
                          ...lesson.questions,
                          {
                            id: "",
                            prompt: "",
                            options: ["", ""],
                            correct: -1,
                            explanation: "",
                          },
                        ],
                      })
                    }
                  >
                    + Добавить вопрос
                  </button>
                  <button
                    className="text-button"
                    onClick={() => {
                      if (confirm("Удалить занятие из этой копии сборника?"))
                        update(
                          lessons.filter((_, i) => i !== index),
                          Math.max(0, index - 1),
                        );
                    }}
                  >
                    Удалить занятие
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
