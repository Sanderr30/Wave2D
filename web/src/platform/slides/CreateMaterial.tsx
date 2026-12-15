import { AccountContext } from "../HostTools";
import { useContext } from "react";
import { Feedback } from "../Notices";
import { memo, useEffect, useRef, useState } from "react";
import { templates } from "./templates";
import {
  allCourses,
  catalog,
  itemKey,
  localCourses,
  sectionOf,
  type Course,
  type Resource,
} from "./courses";
import {
  blankSlide,
  readDeck,
  type Deck,
  type Meta,
  type Version,
} from "./deck";
import { slidesAPI } from "./storage";
import { matchTerms } from "../course";
import { Icon, Modal, Thumb, LectureCover, Curve } from "./Visuals";
import { questionCount, slideCount } from "./CourseArt";
import { experimentById } from "../models";

export type MaterialKind = "lecture" | "test";

const TemplateArt = memo(function TemplateArt({
  id,
  title,
  test,
}: {
  id: string;
  title: string;
  test: boolean;
}) {
  const template = templates.find((t) => t.id === id);
  const lesson = id.startsWith("lecture/") && Number(id.slice(8));
  if (lesson) return <LectureCover id={lesson} title={title} />;
  const previewDeck = !test ? template?.create() : undefined;
  const deck = previewDeck instanceof Promise ? undefined : previewDeck;
  const preview = deck?.slides.find((s) => s.experiment);
  const model = experimentById(preview?.experiment ?? "");
  if (model)
    return (
      <span className="card-diagram template-curve">
        <Curve model={model} parameters={preview?.parameters} />
      </span>
    );
  return (
    <Thumb
      slide={
        deck?.slides[0] ?? { id, title, kind: test ? "question" : "cover" }
      }
    />
  );
});
export function CreateMaterial({
  initial,
  courseId,
  create,
  close,
}: {
  initial: MaterialKind;
  courseId?: string;
  create: (deck: Deck, course?: string) => void;
  close: () => void;
}) {
  const { serverEnabled } = useContext(AccountContext);
  const [kind, pick] = useState(initial);
  const [title, rename] = useState("");
  const [filter, search] = useState("");
  const [group, setGroup] = useState(courseId ?? "");
  const [allTemplates, showAll] = useState(false);
  function select(id: string) {
    setGroup(id);
    showAll(false);
  }
  const [sources, load] = useState<{ decks: Meta[]; courses: Course[] }>();
  const [error, warn] = useState("");
  const [pending, wait] = useState("");
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    let current = true;
    if (!serverEnabled) {
      load({ decks: [], courses: [] });
      return () => {
        live.current = false;
      };
    }
    Promise.all([
      slidesAPI<Meta[]>("editor"),
      slidesAPI<Course[]>("editor-courses"),
    ])
      .then(([decks, courses]) => {
        if (current) load({ decks, courses });
      })
      .catch((e) => {
        if (current) warn(e.message);
      });
    return () => {
      current = false;
      live.current = false;
    };
  }, [serverEnabled]);
  const local = localCourses().drafts;
  const rows = allCourses(sources?.courses);
  const courses = [
    ...local.filter(
      (c, i) =>
        !rows.some((r) => r.id === c.id) &&
        local.findIndex((d) => d.id === c.id) === i,
    ),
    ...rows.map((r) => local.find((c) => c.id === r.id) ?? r),
  ];
  const chosen = courses.find((c) => c.id === group);
  const library = catalog(sources?.decks ?? []);
  const lookup = new Map(library.map((r) => [itemKey(r), r]));
  const match = matchTerms(filter);
  const current =
    chosen && !allTemplates
      ? chosen.items
          .map((it) => lookup.get(itemKey(it)))
          .filter((r): r is Resource => !!r)
      : library;
  const members = current.filter(
    (r) => sectionOf(r) === (kind === "test" ? "tests" : "lectures"),
  );
  const visible = members.filter((r) => match(r.title + " " + r.description));
  const test = kind === "test";
  const label = test ? "Название теста" : "Название лекции";
  const custom = title.trim();
  const choose = (deck: Deck) =>
    create({ ...deck, kind, title: custom || deck.title }, group || undefined);
  const copy = async (r: Resource) => {
    const template = templates.find((t) => t.id === itemKey(r));
    warn("");
    wait(r.id);
    try {
      if (template) {
        const created = await template.create();
        if (live.current) choose(readDeck(created));
        return;
      }
      const v = await slidesAPI<Version>("editor/" + r.id);
      if (!live.current) return;
      const deck = readDeck(v.deck);
      if ((deck.kind === "test") !== test)
        throw new Error("Тип материала изменился. Откройте список заново.");

      choose(deck);
    } catch (e) {
      if (live.current) warn((e as Error).message);
    } finally {
      if (live.current) wait("");
    }
  };
  return (
    <Modal title={test ? "Новый тест" : "Новая лекция"} close={close} wide>
      <div className="create-material">
        <div className="mobile-course-select">
          <label>
            <Icon name="folder" />
            <select
              aria-label="Курс"
              disabled={!!pending}
              value={group}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">Все материалы</option>
              {group && !chosen && (
                <option value={group}>
                  {sources ? "Курс не найден" : "Загрузка…"}
                </option>
              )}
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title || "Без названия"}
                </option>
              ))}
            </select>
            <Icon name="down" />
          </label>
          <a
            className="studio-icon-btn"
            title="Управление курсами"
            aria-label="Управление курсами"
            href="#manage"
          >
            <Icon name="grid" />
          </a>
        </div>
        <nav aria-label="По курсам" className="create-groups">
          <button
            type="button"
            disabled={!!pending}
            aria-pressed={!group}
            onClick={() => select("")}
          >
            <Icon name="grid" />
            Все материалы
          </button>
          <h3>По курсам</h3>
          {courses.map((c) => (
            <button
              type="button"
              key={c.id}
              disabled={!!pending}
              aria-pressed={group === c.id}
              onClick={() => select(c.id)}
            >
              {c.title || "Без названия"}
            </button>
          ))}
          <a href="#manage">
            <Icon name="folder" />
            Управление курсами
          </a>
        </nav>
        <div className="new-material">
          <div className="material-types" role="group" aria-label="Что создать">
            {(["lecture", "test"] as const).map((type) => (
              <button
                type="button"
                key={type}
                className="studio-btn"
                disabled={!!pending}
                aria-pressed={kind === type}
                onClick={() => pick(type)}
              >
                <Icon name={type === "lecture" ? "cover" : "question"} />
                {type === "lecture" ? "Лекция" : "Тест"}
              </button>
            ))}
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!custom || pending || (group && !chosen)) return;
              choose(
                test
                  ? {
                      title: custom,
                      kind,
                      feedback: "end",
                      slides: [blankSlide("question")],
                    }
                  : {
                      title: custom,
                      kind,
                      slides: [{ ...blankSlide("cover"), title: custom }],
                    },
              );
            }}
          >
            <input
              aria-label={label}
              placeholder={label}
              className="studio-input"
              required
              maxLength={160}
              value={title}
              onChange={(event) => rename(event.target.value)}
            />
            <button
              className="studio-btn primary"
              disabled={!custom || !!pending || (!!group && !chosen)}
            >
              Создать
            </button>
          </form>
          <div className="create-filters">
            {chosen ? (
              <div role="group" className="template-scope" aria-label="Шаблоны">
                <button
                  type="button"
                  className="studio-link"
                  aria-pressed={!allTemplates}
                  disabled={!!pending}
                  onClick={() => showAll(false)}
                >
                  Из курса
                </button>
                <button
                  type="button"
                  className="studio-link"
                  aria-pressed={allTemplates}
                  disabled={!!pending}
                  onClick={() => showAll(true)}
                >
                  Все шаблоны
                </button>
              </div>
            ) : (
              <h3>Из шаблона</h3>
            )}
            <input
              type="search"
              className="studio-input"
              placeholder="Поиск по названию"
              aria-label="Поиск шаблонов"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <Feedback
            message={
              sources && group && !chosen
                ? "Курс не найден. Выберите другой курс."
                : error
            }
          />
          {!visible.length && (
            <p role="status">
              {filter
                ? "Ничего не найдено"
                : sources
                  ? "Нет шаблонов в этом курсе"
                  : "Загрузка…"}
            </p>
          )}
          <div className="template-decks">
            {visible.map((r) => {
              const meta =
                r.kind === "deck"
                  ? sources?.decks.find((d) => d.id === r.id)
                  : undefined;
              const origin = meta
                ? (meta.revision === meta.published
                    ? "На сервере"
                    : "Черновик") +
                  " · v" +
                  meta.revision
                : r.kind === "practice"
                  ? "Встроенный тест"
                  : r.description;
              const size = test
                ? questionCount(r.questions ?? r.count)
                : slideCount(r.count);
              return (
                <button
                  type="button"
                  aria-label={r.title + " · " + origin + " · " + size}
                  className="template-deck"
                  key={itemKey(r)}
                  disabled={!!pending || (!!group && !chosen)}
                  onClick={() => void copy(r)}
                >
                  <TemplateArt id={itemKey(r)} title={r.title} test={test} />
                  <span>{r.title}</span>
                  <small>
                    {(!chosen || allTemplates || r.kind === "deck") &&
                      origin + " · "}
                    {size}
                  </small>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}
