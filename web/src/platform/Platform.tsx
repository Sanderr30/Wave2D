import { LecturePoll, PresentationLaunch } from "./LecturePoll";
import { Classroom } from "./Classroom";
import { sourceFigures } from "./sourceRefinements";
import { SourceFigure } from "./SourceFigure";
import { AssistantPanel, HostSessionContext } from "./AssistantPanel";
import { referenceContext, topicContext } from "./assistantContext";
import { Program, SourceLesson, Credits } from "./CoursePages";
import { TeacherMaterials } from "./TeacherMaterials";
import { Courses, Presentations } from "./slides/Catalog";
import { Manage } from "./slides/Manage";
import { Editor } from "./slides/Editor";
import { PublishedDeck } from "./slides/Show";
import { Practice } from "./Practice";
import {
  searchLectures,
  useStudyCapabilities,
  type LectureSearchResult,
} from "./study";
import { sourcesForTopic, sourceHref } from "./syllabus";
import { HostTools } from "./HostTools";
import {
  demoLoginEnabled,
  emitHostEvent,
  getHost,
  hostConfig,
  readDemoSession,
  readProgress,
  setDemoSession,
  writeProgress,
  type Session,
} from "./host";
import { teachingSteps } from "./teaching";
import { MathBlock } from "./MathBlock";
import { MarkdownWithMath } from "./MarkdownWithMath";
import { LessonFigure, visualFor } from "./LessonFigure";
import { Sandbox } from "./WorkshopScene";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  course,
  groups,
  searchCourse,
  matchTerms,
  relatedExperiments,
  controlExamples,
} from "./course";
import { experiments, experimentById } from "./models";
import { ExperimentPanel } from "./ExperimentPanel";
import { QuantumLab } from "./QuantumLab";
import { LectureShow } from "./LectureShow";
import { loadWaves, parseWave, removeWave, saveWave } from "./quantumFiles";
import { download, loadRuns, parseRun, saveRuns } from "./storage";
import { setLanguage } from "../content/i18n";
import "./platform.css";

const glyphs: Record<string, string> = {
  edit: "M15 5l4 4M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15z",
  book: "M4 4h6a3 3 0 0 1 3 3v14a4 4 0 0 0-4-2H4z M13 7a3 3 0 0 1 3-3h5v15h-5a4 4 0 0 0-3 2",
  lab: "M9 3h6 M10 3v7L4 20h16l-6-10V3 M7 15h10",
  search: "M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  save: "M6 3h12v18l-6-4-6 4z",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M5 5l14 14M19 5L5 19",
  play: "M8 4l13 8-13 8z",
  check: "M4 12l5 5L20 6",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
};
export function Mark({ name = "book" }: { name?: string }) {
  return (
    <svg
      className="mark"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={glyphs[name] ?? glyphs.book} />
    </svg>
  );
}
const pageTitles = new Map([
  ["author", "Редактор лекций"],
  ["lecture", "Интерактивная тема"],
  ["manage", "Управление курсами"],
  ["show", "Показ лекции"],
  ["deck", "Лекция"],
  ["teacher", "Материалы преподавателя"],
  ["classroom", "Задание для аудитории"],
  ["program", "Программа курса"],
  ["materials", "Материалы лекции"],
  ["topics", "Интерактивные темы"],
  ["practice", "Самопроверка"],
  ["credits", "Источники"],
  ["sandbox", "Песочница"],
  ["lab", "Лаборатория"],
  ["reference", "Поиск по курсу"],
  ["saved", "Сохранённое"],
  ["presentations", "Презентации"],
  ["course", "Курсы"],
]);

export function Platform({ hash }: { hash: string }) {
  const [demoEnabled] = useState(demoLoginEnabled);
  const [session, setSession] = useState<Session>(() =>
      demoEnabled ? readDemoSession() : { user: null },
    ),
    [hostStatus, setHostStatus] = useState(""),
    [progressReady, setProgressReady] = useState(false);
  const remote = useMemo(() => {
      try {
        return getHost();
      } catch {
        return null;
      }
    }, []),
    sync = useRef(Promise.resolve()),
    remoteReady = useRef(false);
  const [menu, setMenu] = useState(false),
    [completed, setCompleted] = useState(
      () => readProgress(session.user?.id).completed,
    );
  const [rawPath, query = ""] = hash.split("?"),
    path = rawPath || "course",
    parts = path.split("/"),
    active = parts[0] || "course";
  const title = pageTitles.get(active) ?? "Курс физики";
  const section =
    active === "lecture" ? new URLSearchParams(query).get("section") : null;
  const toggleButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  function closeMenu() {
    setMenu(false);
    requestAnimationFrame(() => toggleButton.current?.focus());
  }
  useEffect(() => {
    if (!menu) return;
    const frame = requestAnimationFrame(() =>
      closeButton.current?.focus({ preventScroll: true }),
    );
    const desktop = window.matchMedia("(min-width: 901px)");
    const resize = () => {
      if (desktop.matches) setMenu(false);
    };
    desktop.addEventListener("change", resize);
    return () => {
      cancelAnimationFrame(frame);
      desktop.removeEventListener("change", resize);
    };
  }, [menu]);
  useEffect(() => {
    let alive = true;
    emitHostEvent({ type: "wave2d.ready" });
    const load = async () => {
      try {
        if (remote) {
          const next = await remote.session();
          if (!alive) return;
          setSession(next);
          setCompleted(readProgress(next.user?.id).completed);
          if (next.user && hostConfig().progress !== false) {
            try {
              const progress = await remote.progress(next.csrfToken);
              if (!alive) return;
              remoteReady.current = true;
              writeProgress(progress, next.user.id);
              setCompleted(progress.completed);
            } catch (e) {
              if (alive) setHostStatus((e as Error).message);
            }
          }
        }
      } catch (e) {
        if (alive) setHostStatus((e as Error).message);
      } finally {
        if (alive) setProgressReady(true);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [remote]);
  useEffect(() => {
    if (!progressReady) return;
    const lesson = Number(parts[1]);
    if (
      !["lecture", "show"].includes(active) ||
      !course.some((l) => l.id === lesson)
    )
      return;
    const step =
      active === "show"
        ? teachingSteps[lesson]?.[Number(parts[2] ?? 0)]?.id
        : "reading";
    if (!step) return;
    const p = readProgress(session.user?.id);
    p.completed = completed;
    p.viewed[`${lesson}/${step}`] = new Date().toISOString();
    writeProgress(p, session.user?.id);
    emitHostEvent({ type: "wave2d.viewed", lessonId: lesson, stepId: step });
    if (remote && session.user && remoteReady.current)
      sync.current = sync.current
        .then(() => remote.saveProgress(p, session.csrfToken))
        .catch((e) => setHostStatus((e as Error).message));
  }, [path, progressReady, completed, remote, session]);
  useEffect(() => {
    setLanguage("ru");
  }, []);
  useEffect(() => {
    setMenu(false);
    document.title = `${title} · Wave2D`;
    // Keep section navigation and the page reset in the same effect. A parent
    // reset after the lesson's own scroll would undo links from search.
    const target = section && document.getElementById(`section-${section}`);
    if (!target) {
      window.scrollTo({ top: 0 });
      return;
    }
    const heading = target.querySelector("h2");
    heading?.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
    // Font swaps can reflow all the paragraphs above the link. Keep its
    // position only until the reader scrolls or moves focus elsewhere.
    let position = window.scrollY;
    const observer = new ResizeObserver(() => {
      if (document.activeElement !== heading || window.scrollY !== position) {
        observer.disconnect();
        return;
      }
      target.scrollIntoView({ block: "start" });
      position = window.scrollY;
    });
    observer.observe(target.closest("article") ?? target);
    return () => observer.disconnect();
  }, [path, title, section]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menu) closeMenu();
      if (
        !["author", "show", "manage", "deck", "classroom"].includes(active) &&
        !(active === "practice" && parts[1]) &&
        !document.querySelector("dialog[open]") &&
        (event.metaKey || event.ctrlKey) &&
        event.code === "KeyK"
      ) {
        event.preventDefault();
        setMenu(false);
        window.location.hash = "reference";
        document.getElementById("course-query")?.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [active, menu, path]);
  const complete = (id: number) => {
    if (!progressReady) return;
    const next = completed.includes(id)
      ? completed.filter((n) => n !== id)
      : [...completed, id];
    setCompleted(next);
    try {
      const progress = readProgress(session.user?.id);
      progress.completed = next;
      writeProgress(progress, session.user?.id);
      emitHostEvent({
        type: "wave2d.completed",
        lessonId: id,
        completed: next.includes(id),
      });
    } catch {
      /* Progress remains available for this visit. */
    }
  };
  const toggleDemo = () => {
    const result = setDemoSession(!session.user);
    setSession(result.session);
    setCompleted(readProgress(result.session.user?.id).completed);
    setHostStatus(
      result.saved
        ? ""
        : "Браузер запретил локальное хранение. Демо-вход действует до обновления страницы.",
    );
  };
  if (active === "manage")
    return (
      <main className="platform studio-mode">
        <Manage add={new URLSearchParams(query).get("add") ?? undefined} />
      </main>
    );
  if (active === "show")
    return (
      <main className="platform studio-mode projector-mode">
        {" "}
        <LectureShow
          key={parts[1]}
          id={Number(parts[1])}
          step={Number(parts[2] ?? 0)}
          poll={new URLSearchParams(query).get("poll") === "1"}
        />
      </main>
    );
  if (active === "practice" && parts[1])
    return (
      <main className="platform studio-mode">
        <Practice id={parts[1]} />
      </main>
    );
  if (active === "author" || active === "deck")
    return (
      <main className="platform studio-mode">
        {active === "author" ? (
          <Editor query={query} />
        ) : (
          <PublishedDeck
            key={path}
            id={parts[1] ?? ""}
            practice={parts[2] === "questions"}
          />
        )}
      </main>
    );
  return (
    <div
      className={
        "platform" +
        (active === "classroom" && parts[1] ? " audience-page" : "")
      }
    >
      <a
        className="skip-link"
        href="#platform-main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("platform-main")?.focus();
        }}
      >
        К содержимому
      </a>
      <aside
        id="course-menu"
        onClick={(e) => {
          if ((e.target as Element).closest("a")) setMenu(false);
        }}
        className={`sidebar ${menu ? "is-open" : ""}`}
      >
        <a className="platform-brand" href="#course">
          <span className="brand-emblem">∿</span>
          <strong>Wave2D</strong>
          <span className="beta-label">ФИЗИКА</span>
        </a>
        <button
          className="mobile-close icon-btn"
          aria-label="Закрыть меню"
          ref={closeButton}
          onClick={closeMenu}
        >
          <Mark name="close" />
        </button>
        <button
          className="sidebar-search"
          onClick={() => {
            window.location.hash = "reference";
            setMenu(false);
            requestAnimationFrame(() =>
              document.getElementById("course-query")?.focus(),
            );
          }}
        >
          <Mark name="search" />
          <span>Найти в курсе</span>
          <kbd aria-hidden="true">
            {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}
          </kbd>
        </button>
        <nav aria-label="Основная навигация">
          {[
            ["course", "book", "Курсы"],
            ["presentations", "play", "Презентации"],
            ["sandbox", "lab", "Опыты"],
            ["practice", "check", "Самопроверка"],
            ["saved", "save", "Сохранённое"],
          ].map(([href, icon, label]) => (
            <a
              key={href}
              href={`#${href}`}
              className={
                active === href ||
                (href === "sandbox" && active === "lab") ||
                (href === "course" &&
                  [
                    "lecture",
                    "materials",
                    "topics",
                    "teacher",
                    "program",
                  ].includes(active))
                  ? "selected"
                  : ""
              }
              aria-current={active === href ? "page" : undefined}
            >
              <Mark name={icon} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <a href="#credits">
            <Mark name="grid" />
            Источники и авторство
          </a>
        </div>
      </aside>
      {menu && (
        <button
          className="sidebar-scrim"
          aria-label="Закрыть навигацию"
          onClick={closeMenu}
        />
      )}
      <div className="platform-body" inert={menu}>
        <header className="platform-header">
          <button
            className="mobile-toggle icon-btn"
            aria-label="Открыть меню"
            ref={toggleButton}
            aria-controls="course-menu"
            aria-expanded={menu}
            onClick={() => setMenu(true)}
          >
            <Mark name="menu" />
          </button>
          <div className="breadcrumbs">
            <span>Учебная среда</span>
            <span>/</span>
            <strong>{title}</strong>
          </div>
          <a href="#author" className="header-action editor-shortcut">
            <Mark name="edit" /> Редактор
          </a>
        </header>
        <HostSessionContext.Provider value={session}>
          <main id="platform-main" tabIndex={-1} className="platform-main">
            {active !== "classroom" &&
              (!demoEnabled ||
                ["program", "lecture", "topics"].includes(active)) && (
                <HostTools
                  lessonId={active === "lecture" ? Number(parts[1]) : undefined}
                  session={session}
                  onDemoToggle={demoEnabled ? toggleDemo : undefined}
                />
              )}
            {hostStatus &&
              !["show", "classroom", "author"].includes(active) && (
                <p role="status" className="host-status">
                  {hostStatus} Результаты доступны на этом устройстве.
                </p>
              )}
            {(active === "sandbox" || active === "lab") &&
              !parts[1] &&
              !query && (
                <nav className="catalog-switch" aria-label="Вид опытов">
                  <a
                    aria-current={active === "sandbox" ? "page" : undefined}
                    href="#sandbox"
                  >
                    Интерактивные опыты
                  </a>
                  <a
                    aria-current={active === "lab" ? "page" : undefined}
                    href="#lab"
                  >
                    Графики
                  </a>
                </nav>
              )}
            {active === "teacher" ? (
              <TeacherMaterials key={path} page={active} id={parts[1]} />
            ) : active === "course" ? (
              <Courses id={parts[1]} />
            ) : active === "program" ? (
              <Program
                completed={completed}
                selectedModule={Number(
                  new URLSearchParams(query).get("module"),
                )}
              />
            ) : active === "materials" ? (
              <SourceLesson id={Number(parts[1])} />
            ) : active === "classroom" ? (
              parts[1] ? (
                <Classroom
                  key={path}
                  code={parts[1]}
                  lecture={parts[2] === "lecture"}
                />
              ) : (
                <Presentations />
              )
            ) : active === "credits" ? (
              <Credits />
            ) : active === "practice" ? (
              <Practice id={parts[1]} />
            ) : active === "topics" ? (
              <Catalog
                selected={new URLSearchParams(query).get("group") ?? ""}
                completed={completed}
              />
            ) : active === "lecture" ? (
              <LessonPage
                id={Number(parts[1])}
                completed={completed}
                onComplete={complete}
                progressReady={progressReady}
              />
            ) : active === "sandbox" ? (
              parts[1] === "quantum" ||
              new URLSearchParams(query).has("run") ? (
                <QuantumLab
                  key={new URLSearchParams(query).get("run")}
                  runId={new URLSearchParams(query).get("run")}
                />
              ) : (
                <Sandbox id={parts[1]} query={query} />
              )
            ) : active === "lab" ? (
              <Laboratory
                id={parts[1]}
                runId={new URLSearchParams(query).get("run")}
              />
            ) : active === "reference" ? (
              <Reference />
            ) : active === "saved" ? (
              <Saved />
            ) : active === "presentations" ? (
              <Presentations />
            ) : (
              <div className="empty-state">
                <h1>Страница не найдена</h1>
                <a href="#course" className="button primary">
                  Открыть курс
                </a>
              </div>
            )}
            {((active === "program" && !query) ||
              (active === "practice" && !parts[1])) && (
              <TeacherMaterials page={active} />
            )}
          </main>
        </HostSessionContext.Provider>
      </div>
    </div>
  );
}
function Catalog({
  selected,
  completed,
}: {
  selected: string;
  completed: number[];
}) {
  const filtered = course.filter((l) => !selected || l.group === selected);
  return (
    <>
      <p className="eyebrow">ИНТЕРАКТИВНЫЕ ТЕМЫ</p>
      <h1>Разобрать и попробовать</h1>
      <p className="page-description">
        Готовые объяснения и модели. Номера тем отличаются от номеров исходных
        лекций: их соответствие показано в{" "}
        <a href="#program">программе курса</a>.
      </p>
      <div className="filter-tabs" role="group" aria-label="Фильтр разделов">
        {["", ...groups].map((g) => (
          <a
            key={g}
            href={`#topics${g ? `?group=${encodeURIComponent(g)}` : ""}`}
            className={selected === g ? "active" : ""}
          >
            {g || "Все темы"}
          </a>
        ))}
      </div>
      <div className="lesson-grid">
        {filtered.map((l) => (
          <a href={`#lecture/${l.id}`} className="lesson-card" key={l.id}>
            <div className="lesson-card-top">
              <span className={`topic-label color-${groups.indexOf(l.group)}`}>
                {l.group}
              </span>
              <span className="lesson-index">
                {completed.includes(l.id) ? (
                  <Mark name="check" />
                ) : (
                  `${String(l.id).padStart(2, "0")}`
                )}
              </span>
            </div>
            <h3>{l.title}</h3>
            <p>{l.summary}</p>
            <div className="lesson-card-bottom">
              <span>Этапов: {teachingSteps[l.id].length}</span>
              <span>
                <Mark name="lab" />
                Эксперимент
              </span>
            </div>
          </a>
        ))}
      </div>
    </>
  );
}
function LessonPage({
  id,
  completed,
  onComplete,
  progressReady,
}: {
  id: number;
  completed: number[];
  onComplete: (id: number) => void;
  progressReady: boolean;
}) {
  const lesson = course.find((l) => l.id === id),
    [present, setPresent] = useState(false);
  if (!lesson)
    return (
      <div className="empty-state">
        <h1>Такой лекции нет</h1>
        <a href="#course">Вернуться к курсу</a>
      </div>
    );
  const experiment = experimentById(lesson.experiment)!;
  return (
    <article className={`lesson-page ${present ? "presentation-reading" : ""}`}>
      <div className="page-eyebrow">
        <a href="#topics">Интерактивные темы</a>
        <span>/</span>
        <span>{lesson.group}</span>
      </div>
      <div className="lesson-title">
        <div>
          <p className="eyebrow">ТЕМА {String(id).padStart(2, "0")}</p>
          <h1>{lesson.title}</h1>
          <p className="page-description">{lesson.summary}</p>
        </div>
      </div>
      <div className="button-row lesson-show-link">
        <PresentationLaunch id={id} />
        <LecturePoll key={id} id={id} />
        <button
          className="button"
          aria-pressed={present}
          onClick={() => setPresent((v) => !v)}
        >
          <strong aria-hidden="true">Aa</strong>
          {present ? "Обычный режим" : "Крупный текст"}
        </button>
        <AssistantPanel
          key={`assistant-${id}`}
          getContext={() => topicContext(id)}
          label="Вопрос ИИ-помощнику"
        />
      </div>
      <nav className="lesson-toc" aria-label="Содержание лекции">
        {lesson.sections.map((s, i) => (
          <a key={s.title} href={`#lecture/${id}?section=${i}`}>
            {s.title}
          </a>
        ))}
      </nav>
      <div className="lesson-prose">
        {lesson.sections.map((s, i) => (
          <section
            className="illustrated-section"
            id={`section-${i}`}
            key={s.title}
          >
            <div>
              <h2 id={`lecture/${id}?section=${i}`} tabIndex={-1}>
                {s.title}
              </h2>
              <p>{s.text}</p>
              {s.formula && <MathBlock value={s.formula} />}
              {s.sourceRef && (
                <a
                  className="section-source"
                  href={sourceHref(s.sourceRef.lecture)}
                >
                  Материалы курса: лекция {s.sourceRef.lecture}, с.{" "}
                  {s.sourceRef.page}–{s.sourceRef.end}
                </a>
              )}
            </div>
            <LessonFigure kind={visualFor(id, i)} />
          </section>
        ))}
      </div>
      <div className="section-heading">
        <div>
          <p className="eyebrow purple">ПОПРОБУЙТЕ САМИ</p>
          <h2>{experiment.title}</h2>
          <p>{experiment.description}</p>
        </div>
        <a href={`#lab/${experiment.id}`} className="button">
          В лабораторию
        </a>
      </div>
      <ExperimentPanel key={id} experiment={experiment} compact />
      {(sourceFigures[id] ?? []).map((f) => (
        <SourceFigure key={`${f.lecture}/${f.page}`} {...f} />
      ))}
      <section className="control-example">
        <span className="eyebrow purple">КОНТРОЛЬНЫЙ ПРИМЕР</span>
        <p>{controlExamples[id]}</p>
      </section>
      <div className="related-models button-row">
        {relatedExperiments[id]
          .filter((key) => key !== experiment.id)
          .map((key) => (
            <a key={key} href={`#lab/${key}`} className="button">
              {experimentById(key)!.title}
            </a>
          ))}
      </div>
      <div className="exercise-grid">
        <section className="exercise">
          <span className="eyebrow">ЗАДАНИЕ</span>
          <h3>Проверьте зависимость</h3>
          <p>{lesson.exercise}</p>
        </section>
        <section className="exercise">
          <span className="eyebrow">ВОПРОС ДЛЯ ПРОВЕРКИ</span>
          <h3>{lesson.question}</h3>
          <details>
            <summary>Посмотреть объяснение</summary>
            <p>{lesson.answer}</p>
          </details>
        </section>
      </div>
      {teachingSteps[id].some((s) => s.kind === "scene") && (
        <section className="lesson-scenes">
          <h2>Посмотреть и попробовать</h2>
          <div className="button-row">
            {teachingSteps[id].map((s, i) =>
              s.kind === "scene" ? (
                <a className="button" key={s.id} href={`#show/${id}/${i}`}>
                  {s.title}
                </a>
              ) : null,
            )}
          </div>
        </section>
      )}

      {sourcesForTopic(id).length > 0 && (
        <section className="topic-sources">
          <h2>В материалах курса</h2>
          {sourcesForTopic(id).map((source) => (
            <a key={source.id} href={sourceHref(source.id)}>
              Лекция {source.id}. {source.title}
            </a>
          ))}
        </section>
      )}
      <p className="lesson-source">
        Проверить и прочитать подробнее:{" "}
        <a href={lesson.source} target="_blank" rel="noreferrer">
          OpenStax · University Physics
        </a>
      </p>
      <div className="lesson-end">
        <button
          className={`button ${completed.includes(id) ? "" : "primary"}`}
          disabled={!progressReady}
          onClick={() => onComplete(id)}
        >
          <Mark name="check" />
          {completed.includes(id)
            ? "Изучено · снять отметку"
            : "Отметить изученной"}
        </button>
        {id < 16 && (
          <a href={`#lecture/${id + 1}`} className="button">
            Следующая тема
          </a>
        )}
      </div>
    </article>
  );
}
function Laboratory({ id, runId }: { id?: string; runId: string | null }) {
  const [filter, setFilter] = useState(""),
    e = id ? experimentById(id) : null;
  const run = useMemo(
    () =>
      runId && id !== "quantum"
        ? loadRuns().find((r) => r.id === runId && r.experiment === id)
        : undefined,
    [id, runId],
  );
  if (id === "quantum")
    return <QuantumLab key={runId ?? "new"} runId={runId} />;
  if (id && !e)
    return (
      <div className="empty-state">
        <h1>Модель не найдена</h1>
        <a href="#lab">Все эксперименты</a>
      </div>
    );
  if (e) {
    return (
      <>
        <div className="page-eyebrow">
          <a href="#lab">Лаборатория</a>
          <span>/</span>
          <span>{e.category}</span>
        </div>
        <h1>{e.title}</h1>
        <p className="page-description">{e.description}</p>
        {["oscillator", "quantum-oscillator", "coherent-oscillator"].includes(
          e.id,
        ) && (
          <nav
            className="oscillator-links"
            aria-label="Сравнить модели осциллятора"
          >
            {[
              ["oscillator", "Пружина"],
              ["quantum-oscillator", "Уровни энергии"],
              ["coherent-oscillator", "Волновой пакет"],
            ].map(([key, title]) => (
              <a
                key={key}
                className={key === e.id ? "button primary" : "button"}
                href={`#lab/${key}`}
                aria-current={key === e.id ? "page" : undefined}
              >
                {title}
              </a>
            ))}
          </nav>
        )}
        {runId && !run && (
          <p role="status">
            Сохранённый запуск не найден на этом устройстве. Загружены начальные
            настройки.
          </p>
        )}
        <ExperimentPanel key={`${id}-${runId}`} experiment={e} initial={run} />
      </>
    );
  }
  const matches = matchTerms(filter);
  const filtered = experiments.filter((e) =>
    matches([e.title, e.description, e.category].join(" ")),
  );
  return (
    <>
      <div className="eyebrow purple">СВОБОДНЫЙ ЭКСПЕРИМЕНТ</div>
      <h1>Лаборатория</h1>
      <p className="page-description">
        Изменяйте параметры, сравнивайте результаты и сохраняйте данные.
      </p>
      <input
        className="search-field"
        aria-label="Найти эксперимент"
        placeholder="Найти эксперимент…"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />
      <div className="lab-grid">
        {filtered.map((e) => (
          <a className="lab-card" key={e.id} href={`#lab/${e.id}`}>
            <div className="lab-card-icon">
              <Mark name="lab" />
            </div>
            <span className="topic-label">{e.category}</span>
            <h2>{e.title}</h2>
            <p>{e.description}</p>
            <span className="lab-card-meta">График · Сравнение · CSV</span>
          </a>
        ))}
      </div>
      {!filtered.length && (
        <div className="empty-state">
          Эксперимент не найден. Попробуйте другое название.
        </div>
      )}
    </>
  );
}
type ReferenceSearch =
  | { status: "idle" | "pending" }
  | { status: "success"; results: LectureSearchResult[] }
  | { status: "error"; message: string };

function Reference() {
  const [query, setQuery] = useState<string>(() =>
    typeof history.state?.wave2dSearch === "string"
      ? history.state.wave2dSearch.slice(0, 500)
      : "",
  );
  const [search, setSearch] = useState<ReferenceSearch>({ status: "idle" });
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const { searchAvailable: available, available: assistant } =
    useStudyCapabilities();
  const hostAssistant =
    !!hostConfig().assistant && !!(window.wave2dHost || hostConfig().apiBase);
  const [semantic, mode] = useState(false);
  const aiResults = search.status === "success";
  const results: (LectureSearchResult & { experiment?: string })[] = aiResults
    ? search.results
    : semantic || !query.trim()
      ? []
      : searchCourse(query).map(({ lesson, section, index }) => ({
          href: `#lecture/${lesson.id}?section=${index}`,
          title: section.title,
          label: `${lesson.group} · ${lesson.id}. ${lesson.title}`,
          text: section.text,
          formula: section.formula,
          experiment: lesson.experiment,
        }));

  useEffect(() => {
    input.current?.focus();
    return () => request.current?.abort();
  }, []);

  const editQuery = (value: string, ai = semantic) => {
    request.current?.abort();
    setSearch({ status: "idle" });
    setQuery(value);
    // Keep only literal keyword searches in this history entry. Never
    // resubmit an AI request when a student goes back from a result.
    try {
      history.replaceState(
        { ...history.state, wave2dSearch: ai ? "" : value },
        "",
      );
    } catch {
      /* Optional history */
    }
  };

  const submitSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = query.trim();
    if (!semantic || !available || !text || search.status === "pending") return;
    const controller = new AbortController();
    request.current = controller;
    setSearch({ status: "pending" });
    try {
      const matches = await searchLectures(text, controller.signal);
      if (!controller.signal.aborted) {
        setSearch({ status: "success", results: matches });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setSearch({
          status: "error",
          message:
            error instanceof Error && !(error instanceof TypeError)
              ? error.message
              : "ИИ-поиск сейчас недоступен. Попробуйте ещё раз.",
        });
      }
    }
  };

  return (
    <>
      <div className="reference-heading">
        <h1>Поиск по курсу</h1>
      </div>
      {available && (
        <div className="catalog-switch" role="group" aria-label="Режим поиска">
          {[false, true].map((ai) => (
            <button
              type="button"
              key={String(ai)}
              aria-pressed={semantic === ai}
              onClick={() => {
                if (semantic !== ai) {
                  mode(ai);
                  editQuery(query, ai);
                }
                input.current?.focus();
              }}
            >
              {ai ? "По смыслу с ИИ" : "По словам"}
            </button>
          ))}
        </div>
      )}
      <form
        className={"reference-search-form" + (semantic ? "" : " lexical")}
        role="search"
        onSubmit={submitSearch}
      >
        <div className="reference-search">
          <Mark name="search" />
          <input
            ref={input}
            id="course-query"
            aria-label="Поиск по материалам курса"
            placeholder={semantic ? "Вопрос по курсу" : "Термин или тема"}
            maxLength={500}
            value={query}
            onChange={(event) => editQuery(event.target.value)}
          />
          {query && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Очистить поиск"
              onClick={() => {
                editQuery("");
                input.current?.focus();
              }}
            >
              <Mark name="close" />
            </button>
          )}
        </div>
        {semantic && (
          <button
            className="button primary"
            type="submit"
            disabled={
              !available || !query.trim() || search.status === "pending"
            }
          >
            Найти по смыслу
          </button>
        )}
      </form>
      {search.status === "error" && (
        <p className="results-count assistant-error" role="alert">
          {search.message}
        </p>
      )}
      {!query.trim() && (
        <div className="search-samples">
          {(semantic
            ? [
                "Почему меняется цвет тонкой плёнки?",
                "Как частица проходит через барьер?",
              ]
            : ["Интерференция", "Магнитное поле", "Туннелирование"]
          ).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => {
                editQuery(q);
                input.current?.focus();
              }}
            >
              {q}
            </button>
          ))}
        </div>
      )}
      <p className="results-count" role="status">
        {semantic
          ? search.status === "pending"
            ? "Ищем по смыслу…"
            : aiResults
              ? "Найдено по смыслу — " + results.length
              : ""
          : query.trim()
            ? "Найдено разделов — " + results.length
            : ""}
      </p>
      {((semantic && assistant && aiResults) ||
        (hostAssistant && query.trim() && !available)) && (
        <AssistantPanel
          label="Обсудить с ИИ"
          getContext={(question) => referenceContext(question, query)}
        />
      )}
      <div className="reference-list">
        {results.map(({ href, title, label, text, formula, experiment }) => (
          <article key={href}>
            <div className="topic-label">{label}</div>
            <h2>
              <a href={href}>{title}</a>
            </h2>
            <MarkdownWithMath text={text} />
            {formula && <MathBlock value={formula} />}
            {experiment && (
              <a className="text-button" href={`#lab/${experiment}`}>
                Открыть связанный эксперимент
              </a>
            )}
          </article>
        ))}
      </div>
      {query.trim() && (!semantic || aiResults) && results.length === 0 && (
        <div className="empty-state">
          <h2>Ничего не нашлось</h2>
          <p>
            {aiResults
              ? "Попробуйте переформулировать запрос."
              : "Попробуйте название явления или короткий термин."}
          </p>
        </div>
      )}
    </>
  );
}
function Saved() {
  const [runs, setRuns] = useState(loadRuns),
    [waves, setWaves] = useState(loadWaves),
    [message, setMessage] = useState(""),
    input = useRef<HTMLInputElement>(null);
  const importFile = async (file: File) => {
    try {
      if (file.size > 8_000_000) throw new Error("Файл больше 8 МБ.");
      const text = await file.text();
      if (JSON.parse(text)?.kind === "wave2d") {
        saveWave(parseWave(text));
        setWaves(loadWaves());
        setMessage("Двумерный опыт импортирован.");
        return;
      }
      const run = parseRun(text),
        next = [run, ...loadRuns()].slice(0, 20);
      saveRuns(next);
      setRuns(next);
      setMessage("Эксперимент импортирован.");
    } catch (err) {
      setMessage((err as Error).message);
    }
  };
  const remove = (id: string) => {
    try {
      const next = runs.filter((r) => r.id !== id);
      saveRuns(next);
      setRuns(next);
      setMessage("Запуск удалён из списка.");
    } catch (err) {
      setMessage((err as Error).message);
    }
  };
  return (
    <>
      <div className="section-heading">
        <div>
          <div className="eyebrow purple">ВАШИ ЭКСПЕРИМЕНТЫ</div>
          <h1>Сохранённое</h1>
        </div>
        <button className="button" onClick={() => input.current?.click()}>
          Импортировать файл
        </button>
      </div>
      <p className="page-description">
        До 20 расчётных графиков и 3 двумерных состояний на этом устройстве. Для
        переноса на другой компьютер скачайте файл эксперимента.
      </p>
      <input
        ref={input}
        hidden
        type="file"
        accept=".json,application/json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void importFile(file);
          event.target.value = "";
        }}
      />
      <p role="status" className="status-message">
        {message}
      </p>
      {runs.length === 0 && waves.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Mark name="save" />
          </div>
          <h2>Здесь появятся ваши запуски</h2>
          <p>
            Откройте эксперимент, выберите параметры и нажмите «Сохранить
            запуск».
          </p>
          <a className="button primary" href="#lab">
            Выбрать эксперимент
          </a>
        </div>
      ) : (
        <div className="saved-list">
          {waves.map((run) => (
            <article className="saved-card" key={run.id}>
              <span className="topic-label">
                Двумерное состояние ·{" "}
                {new Date(run.createdAt).toLocaleString("ru-RU")}
              </span>
              <h2>{run.title}</h2>
              <p>
                k = {run.settings.k} · σx = {run.settings.sigmaX} · σy ={" "}
                {run.settings.sigmaY}
              </p>
              <div className="button-row">
                <a
                  className="button primary"
                  href={`#lab/quantum?run=${encodeURIComponent(run.id)}`}
                >
                  Продолжить расчёт
                </a>
                <button
                  className="button"
                  onClick={() =>
                    download(
                      "wave2d-state.json",
                      JSON.stringify(run),
                      "application/json",
                    )
                  }
                >
                  Скачать
                </button>
                <button
                  className="button ghost"
                  onClick={() => {
                    try {
                      removeWave(run.id);
                      setWaves(loadWaves());
                    } catch {
                      setMessage("Не удалось удалить состояние.");
                    }
                  }}
                >
                  Удалить
                </button>
              </div>
            </article>
          ))}
          {runs.map((run) => (
            <article className="saved-card" key={run.id}>
              <div>
                <span className="topic-label">
                  {new Date(run.createdAt).toLocaleString("ru-RU")}
                </span>
                <h2>{run.title}</h2>
                <p>
                  {experimentById(run.experiment)
                    ?.controls.map(
                      (c) => `${c.label}: ${run.parameters[c.key]} ${c.unit}`,
                    )
                    .join(" · ")}
                </p>
              </div>
              <div className="button-row">
                <a
                  className="button primary"
                  href={`#lab/${run.experiment}?run=${encodeURIComponent(run.id)}`}
                >
                  Восстановить
                </a>
                <button
                  className="button"
                  onClick={() =>
                    download(
                      `${run.experiment}.json`,
                      JSON.stringify(run, null, 2),
                      "application/json",
                    )
                  }
                >
                  Скачать
                </button>
                <button
                  className="button ghost"
                  aria-label={`Удалить ${run.title}`}
                  onClick={() => remove(run.id)}
                >
                  Удалить
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
