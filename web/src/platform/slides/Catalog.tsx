import { matchTerms } from "../course";
import { useEffect, useState } from "react";
import { PresentationLaunch } from "../LecturePoll";
import { modules } from "../syllabus";
import { type Meta, validId } from "./deck";
import { slidesAPI } from "./storage";
import {
  catalog,
  itemKey,
  itemHref,
  type Course,
  type Resource,
} from "./courses";
import { LectureCover, Thumb } from "./Visuals";

function usePublic<T>(route: string) {
  const [state, set] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let live = true;
    set({});
    slidesAPI<T>(route)
      .then((data) => {
        if (live) set({ data });
      })
      .catch((e) => {
        if (live) set({ error: e.message });
      });
    return () => {
      live = false;
    };
  }, [route]);
  return state;
}
function Preview({ item: r }: { item: Resource }) {
  if (r.kind === "lecture")
    return <LectureCover id={Number(r.id)} title={r.title} />;
  return (
    <div className="card-diagram">
      <Thumb slide={{ id: r.id, kind: "cover", title: "" }} />
    </div>
  );
}

export function Courses({ id }: { id?: string }) {
  if (id)
    return validId.test(id) ? (
      <CoursePage key={id} id={id} />
    ) : (
      <p role="alert">Курс не найден.</p>
    );
  return <CourseHome />;
}
function CourseHome() {
  const { data: list, error } = usePublic<Course[]>("courses");
  return (
    <>
      <header className="catalog-heading">
        <div>
          <p className="eyebrow">КУРСЫ</p>
          <h1>Интерактивная физика</h1>
        </div>
        <a className="button" href="#manage">
          Управление курсами
        </a>
      </header>
      <div className="course-shelves">
        <section className="shelf primary-course">
          <header>
            <span>16 лекций</span>
            <h2>
              <a href="#program">Атомная физика</a>
            </h2>
          </header>
          <ol>
            {modules.map((m, i) => (
              <li key={m.title}>
                <a href={"#program?module=" + (i + 1)}>
                  {m.title}
                  <span aria-hidden="true">→</span>
                </a>
              </li>
            ))}
          </ol>
          <a className="button" href="#program">
            Программа курса
          </a>
        </section>
        {list?.map((c) => (
          <a
            key={c.id}
            className="shelf shared-course"
            href={"#course/" + c.id}
          >
            <div className="shelf-cover">
              <Thumb slide={{ kind: "cover", id: c.id, title: c.title }} />
            </div>
            <h2>{c.title}</h2>
            <span>Материалов — {c.items.length}</span>
          </a>
        ))}
      </div>
      {error && (
        <p className="catalog-warning" role="status">
          Курсы преподавателя сейчас недоступны.
        </p>
      )}
    </>
  );
}
function CoursePage({ id }: { id: string }) {
  const { data: course, error } = usePublic<Course>("courses/" + id);
  const { data: decks, error: deckError } = usePublic<Meta[]>("public");
  const map = new Map(catalog(decks ?? []).map((r) => [itemKey(r), r]));
  return (
    <>
      <a className="text-button" href="#course">
        ← Все курсы
      </a>
      {!course ? (
        <p role="status">{error || "Открываем курс…"}</p>
      ) : (
        <>
          <header className="catalog-heading">
            <h1>{course.title}</h1>
          </header>
          <ol className="course-order">
            {course.items.map((it, i) => {
              const r = map.get(itemKey(it));
              return (
                <li key={itemKey(it)}>
                  <a href={itemHref(it, id)}>
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    <div>
                      <small>{r?.description ?? "Презентация"}</small>
                      <h2>
                        {r?.title ??
                          (deckError ? "Открыть материал" : "Загрузка…")}
                      </h2>
                    </div>
                    <span aria-hidden="true">→</span>
                  </a>
                </li>
              );
            })}
          </ol>
          {!course.items.length && (
            <p>В этом курсе пока нет опубликованных материалов.</p>
          )}
        </>
      )}
    </>
  );
}
export function Presentations() {
  const { data: decks, error } = usePublic<Meta[]>("public");
  const [query, search] = useState("");
  const [filter, choose] = useState("");
  const match = matchTerms(query);
  const list = catalog(decks ?? []).filter(
    (r) =>
      r.kind !== "practice" &&
      (!filter || r.kind === filter) &&
      match(r.title + " " + r.description),
  );
  return (
    <>
      <header className="catalog-heading">
        <h1>Презентации</h1>
        <a href="#author?new=1" className="button primary">
          Новая презентация
        </a>
      </header>
      <div className="catalog-filters">
        <input
          type="search"
          placeholder="Поиск по названию"
          aria-label="Поиск презентаций"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        {!!decks?.length && (
          <div
            className="catalog-switch"
            role="group"
            aria-label="Источник презентаций"
          >
            {[
              ["", "Все"],
              ["lecture", "Встроенные"],
              ["deck", "От преподавателя"],
            ].map(([value, label]) => (
              <button
                key={value}
                aria-pressed={filter === value}
                onClick={() => choose(value)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="catalog-grid">
        {list.map((r) => (
          <article className="presentation-card" key={itemKey(r)}>
            <Preview item={r} />
            <header>
              <span>{r.description}</span>
              <span>Слайдов — {r.count}</span>
            </header>
            <h2>{r.title}</h2>
            <div className="catalog-card-actions">
              {r.kind === "lecture" ? (
                <>
                  <PresentationLaunch id={Number(r.id)} library />
                  <a
                    className="text-button"
                    href={"#author?template=" + itemKey(r)}
                    aria-label={"Использовать шаблон «" + r.title + "»"}
                  >
                    Как шаблон
                  </a>
                </>
              ) : (
                <a className="button" href={"#deck/" + r.id}>
                  Открыть показ
                </a>
              )}
            </div>
          </article>
        ))}
      </div>
      {!list.length && <p role="status">Ничего не найдено</p>}
      {error && (
        <p className="catalog-warning">
          Презентации преподавателя сейчас недоступны.
        </p>
      )}
    </>
  );
}
