import { useEffect, useRef, useState } from "react";
import { Mark } from "../Mark";
import { notify } from "../Notices";
import { matchTerms } from "../course";
import {
  catalog,
  allCourses,
  itemKey,
  sectionOf,
  type Section,
  type Course,
  type Resource,
  type Item,
} from "./courses";
import { type Meta } from "./deck";
import { hasCourseChanges, publishItems } from "./quickCourse";
import { slidesAPI, SlideError } from "./storage";
import { Icon } from "./Visuals";

const sections = [
  ["lectures", "Лекции"],
  ["tests", "Тесты"],
  ["experiments", "Опыты"],
] as const;
export function CourseSettings({
  id,
  initial,
  close,
}: {
  id: string;
  initial?: string | null;
  close: (section?: Section) => void;
}) {
  const [course, set] = useState<Course>();
  const [resources, library] = useState<Resource[]>([]);
  const [error, warn] = useState("");
  const [busy, wait] = useState("");
  const [filter, search] = useState("");
  const [active, pick] = useState<Section>(
    sections.find(([key]) => key === initial)?.[0] ?? "lectures",
  );
  const [revision, reload] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    let live = true;
    warn("");
    Promise.all([
      slidesAPI<Course[]>("editor-courses"),
      slidesAPI<Meta[]>("editor"),
    ])
      .then(([rows, decks]) => {
        if (!live) return;
        const next = allCourses(rows).find((c) => c.id === id);
        if (!next) throw Error("Курс не найден.");
        library(catalog(decks));
        set(next);
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, revision]);
  const manage = "#manage?course=" + id;
  if (!course)
    return (
      <section className="course-settings">
        <button className="text-button" onClick={() => close()}>
          К курсу
        </button>
        <p role="status">{error || "Открываем курс…"}</p>
        {error && (
          <button className="button" onClick={() => reload((v) => v + 1)}>
            Повторить
          </button>
        )}
      </section>
    );
  const blocked = hasCourseChanges(course);
  const included = new Map(course.items.map((i) => [itemKey(i), i]));
  const byKey = new Map(resources.map((r) => [itemKey(r), r]));
  const program = course.items.flatMap((i) => byKey.get(itemKey(i)) ?? []);
  const options = [
    ...program,
    ...resources.filter(
      (r) => !included.has(itemKey(r)) && sectionOf(r) === "experiments",
    ),
  ];
  const visible = program.filter(
    (r) => r.available && !included.get(itemKey(r))?.hidden,
  );
  const count = (section: Section) =>
    visible.filter((r) => sectionOf(r) === section).length;
  function done() {
    // The last hidden item may have removed the tab from the published course.
    const available = sections.filter(([section]) => count(section));
    close(available.some(([s]) => s === active) ? active : available[0]?.[0]);
  }
  const match = matchTerms(filter);
  const rows = options.filter(
    (r) => sectionOf(r) === active && match(r.title + " " + r.description),
  );
  async function toggle(base: Course, r: Resource, item?: Item) {
    if (lock.current) return;
    const key = itemKey(r);
    lock.current = true;
    wait(key);
    const items = item
      ? base.items.map((i) => (i === item ? { ...i, hidden: !i.hidden } : i))
      : [...base.items, { id: r.id, kind: r.kind }];
    try {
      const saved = await publishItems(base, items);
      set(saved);
      notify(
        item && !item.hidden
          ? "Скрыто от студентов в этом курсе"
          : "Доступно студентам в этом курсе",
      );
    } catch (e) {
      notify((e as Error).message, "error");
      if (e instanceof SlideError && e.status === 409) {
        set(undefined);
        reload((v) => v + 1);
      }
    } finally {
      lock.current = false;
      wait("");
    }
  }
  return (
    <div className="course-page course-settings">
      <div className="course-trail">
        <button
          type="button"
          className="text-button"
          onClick={done}
          disabled={!!busy}
        >
          <Icon name="back" />К курсу
        </button>
      </div>
      <header className="catalog-heading">
        <h1>{course.title}</h1>
        <div className="course-edit-actions">
          <a href={manage} className="button">
            <Mark name="settings" />
            Состав и порядок
          </a>
          <button className="button primary" onClick={done} disabled={!!busy}>
            Готово
          </button>
        </div>
      </header>
      <div className="course-edit-bar">
        <nav className="course-tabs" aria-label="Материалы курса">
          {sections.map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={key === active}
              onClick={() => {
                pick(key);
                search("");
              }}
            >
              {label}
              <span>{count(key)}</span>
            </button>
          ))}
        </nav>
        <div className="course-edit-actions">
          <a className="button" href={"#author?new=lecture&course=" + id}>
            <Mark name="plus" />
            Лекция
          </a>
          <a className="button" href={"#author?new=test&course=" + id}>
            <Mark name="plus" />
            Тест
          </a>
        </div>
      </div>
      {blocked && (
        <div className="course-draft-link">
          <a href={manage}>
            <Mark name="edit" />
            Продолжить редактирование черновика курса
          </a>
        </div>
      )}
      {active === "experiments" && (
        <input
          type="search"
          className="search-field"
          placeholder="Найти опыт"
          aria-label="Найти опыт"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <div className="visibility-columns">
        <span>
          {active === "experiments" ? "Библиотека опытов" : "В программе"}
        </span>
        <span>Видно студентам</span>
      </div>
      <ol className="visibility-list">
        {rows.map((r, i) => {
          const key = itemKey(r),
            item = included.get(key);
          const visible = !!item && !item.hidden && r.available;
          const action = visible ? "Скрыть" : "Показать";
          const custom = r.kind === "deck";
          return (
            <li key={key} className={visible ? "visible" : ""}>
              <span className="material-number">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="material-name">
                {r.title}
                {!r.available && <small>Снято с публикации</small>}
              </span>
              {active !== "experiments" && (
                <a
                  className="material-action"
                  title={custom ? "Редактировать" : "Создать копию"}
                  aria-label={
                    (custom ? "Редактировать " : "Создать копию ") + r.title
                  }
                  href={
                    "#author?" +
                    (custom ? "edit=" + r.id : "template=" + key) +
                    "&course=" +
                    id
                  }
                >
                  {custom ? <Mark name="edit" /> : <Icon name="duplicate" />}
                  {custom ? "Изменить" : "Создать копию"}
                </a>
              )}
              <button
                type="button"
                role="switch"
                aria-checked={visible}
                className="wave-switch"
                aria-label={action + " «" + r.title + "»"}
                title={action + " студентам"}
                disabled={!!busy || blocked || !r.available}
                onClick={() => void toggle(course, r, item)}
              >
                <span />
              </button>
            </li>
          );
        })}
      </ol>
      {!rows.length && (
        <p className="empty-course">
          {filter ? "Совпадений нет" : "В этом разделе пока нет материалов."}
        </p>
      )}
    </div>
  );
}
