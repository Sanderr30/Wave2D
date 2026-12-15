import { Feedback } from "../Notices";
import { useContext, useState } from "react";
import { AccountContext } from "../HostTools";
import { CourseSettings } from "./CourseSettings";
import { Mark } from "../Mark";
import { MaterialList } from "./MaterialList";
import { type Meta, validId } from "./deck";
import {
  allCourses,
  catalog,
  courseHref,
  itemKey,
  sectionOf,
  type Course,
  type Resource,
} from "./courses";
import { usePublic } from "./publicData";
import {
  CourseArt,
  lectureCount,
  testCount,
  experimentCount,
} from "./CourseArt";

const tabs = [
  ["lectures", "Лекции"],
  ["tests", "Тесты"],
  ["experiments", "Опыты"],
] as const;
function materials(row: Course, resources: Map<string, Resource>) {
  return row.items
    .map((i) => resources.get(itemKey(i)))
    .filter((r): r is Resource => !!r && r.available);
}
function details(items: Resource[]) {
  const counts = tabs.map(
    ([key]) => items.filter((i) => sectionOf(i) === key).length,
  );
  return [lectureCount, testCount, experimentCount]
    .flatMap((f, i) => (counts[i] ? [f(counts[i])] : []))
    .join(" · ");
}
function CourseCard({ row, items }: { row: Course; items: Resource[] }) {
  return (
    <a className="course-tile" href={courseHref(row.id)}>
      <CourseArt id={row.id} />
      <div>
        <h2>{row.title}</h2>
        <p>{details(items)}</p>
      </div>
      <span>
        Программа курса <Mark name="arrow" />
      </span>
    </a>
  );
}

export function Courses({
  id,
  completed,
  tab,
}: {
  id?: string;
  completed?: number[];
  tab?: string | null;
}) {
  const { canEdit } = useContext(AccountContext);
  const [edit, select] = useState("");
  const [refresh, load] = useState(0);
  const { data: list, error } = usePublic<Course[]>("courses", refresh);
  const { data: decks, error: deckError } = usePublic<Meta[]>(
    "public",
    refresh,
  );
  const courses = allCourses(list);
  const library = catalog(decks ?? []);
  const map = new Map(library.map((r) => [itemKey(r), r]));
  const current = courses.find((c) => c.id === id);
  const attached = new Set(courses.flatMap((c) => c.items.map(itemKey)));
  const loose = library.filter(
    (r) =>
      r.kind === "deck" && r.format !== "test" && !attached.has(itemKey(r)),
  );
  if (canEdit && id && edit === id && validId.test(id))
    return (
      <CourseSettings
        id={id}
        initial={tab}
        close={(section) => {
          select("");
          load((v) => v + 1);
          if (section) location.hash = courseHref(id, section);
        }}
      />
    );
  if (!id)
    return (
      <>
        <header className="catalog-heading">
          <h1>Курсы</h1>
          {canEdit && (
            <a className="text-button course-edit-link" href="#manage">
              <Mark name="edit" />
              Управление курсами
            </a>
          )}
        </header>
        <div className="course-tiles">
          {courses.map((row) => (
            <CourseCard key={row.id} row={row} items={materials(row, map)} />
          ))}
        </div>
        {(list || error) && loose.length > 0 && (
          <section className="loose-items">
            <h2>{error ? "Материалы" : "Вне курсов"}</h2>
            <MaterialList items={loose} />
          </section>
        )}
        {(error || deckError) && (
          <Feedback message="Не удалось загрузить часть материалов с сервера." />
        )}
      </>
    );
  if (!current)
    return !list && !error && validId.test(id) ? (
      <p role="status">Загрузка курса…</p>
    ) : (
      <div className="empty-state">
        <h1>{error ? "Не удалось открыть курс" : "Курс не найден"}</h1>
        <a href="#course">К курсам</a>
      </div>
    );
  const items = materials(current, map);
  // A published program can replace a bundled course. Server deck metadata
  // determines whether a row belongs to Lectures or Tests. Wait for both
  // before making any tab clickable, including on return from an experiment.
  const waiting =
    (!list && !error) ||
    (current.items.some((i) => i.kind === "deck") && !decks && !deckError);
  return (
    <CoursePage
      key={id}
      course={current}
      edit={canEdit ? () => select(id) : undefined}
      items={items}
      completed={completed}
      tab={tab}
      loading={waiting}
      error={
        !!(deckError && current.items.some((i) => i.kind === "deck")) || !!error
      }
    />
  );
}
function CoursePage({
  course,
  edit,
  items,
  completed,
  tab,
  loading,
  error,
}: {
  course: Course;
  edit?: () => void;
  items: Resource[];
  completed?: number[];
  tab?: string | null;
  loading: boolean;
  error: boolean;
}) {
  const active = tab;
  const available = tabs.filter(([key]) =>
    items.some((i) => sectionOf(i) === key),
  );
  const selected =
    available.find(([key]) => key === active)?.[0] ?? available[0]?.[0];
  const filtered = items.filter((i) => sectionOf(i) === selected);
  return (
    <div className="course-page">
      <div className="course-trail">
        <a href="#course">
          <Mark name="chevron" />
          Курсы
        </a>
      </div>
      <header className="catalog-heading">
        <h1>{course.title}</h1>
        {edit && (
          <button
            className="button course-edit-link"
            type="button"
            onClick={edit}
          >
            <Mark name="edit" />
            Редактировать курс
          </button>
        )}
      </header>
      {!loading && available.length > 1 && (
        <nav aria-label="Материалы курса" className="course-tabs">
          {available.map(([key, title]) => (
            <a
              key={key}
              href={courseHref(course.id, key)}
              aria-current={key === selected ? "page" : undefined}
            >
              {title}
              <span>{items.filter((i) => sectionOf(i) === key).length}</span>
            </a>
          ))}
        </nav>
      )}
      {loading ? (
        <p role="status">Загрузка материалов…</p>
      ) : (
        <MaterialList items={filtered} completed={completed} from={course.id} />
      )}
      {error && <Feedback message="Некоторые материалы не загрузились." />}
      {!loading && !selected && !error && (
        <p>В курсе пока нет доступных материалов.</p>
      )}
    </div>
  );
}
