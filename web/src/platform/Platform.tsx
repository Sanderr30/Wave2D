import { Classroom } from "./Classroom";
import {
  atomicId,
  generalId,
  fromCourse,
  courseHref,
  withCourse,
} from "./slides/courses";
import { AssistantPanel, HostSessionContext } from "./AssistantPanel";
import { topicContext } from "./assistantContext";
import { LecturePlan, PublishedPlan, Credits } from "./CoursePages";
import { TeacherMaterials } from "./TeacherMaterials";
import { Courses } from "./slides/Catalog";
import { Manage } from "./slides/Manage";
import { Editor } from "./slides/Editor";
import { PublishedDeck } from "./slides/Show";
import { Practice } from "./Practice";
import { Reference } from "./Reference";
import { sourceHref } from "./syllabus";
import { editorKey, rememberEditor } from "./slides/storage";
import { AccountButton, AccountContext } from "./HostTools";
import {
  mockLoginEnabled,
  bindSiteProfile,
  emitHostEvent,
  getHost,
  hostConfig,
  readMockSession,
  readProgress,
  setMockSession,
  writeProgress,
  type Session,
  type Profile,
} from "./host";
import { teachingSteps } from "./teaching";
import { MathBlock } from "./MathBlock";
import { LessonFigure, visualFor } from "./LessonFigure";
import { Sandbox } from "./WorkshopScene";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  course,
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

import { Mark } from "./Mark";
const pageTitles = new Map([
  ["author", "Редактор"],
  ["lecture", "Лекция"],
  ["plan", "Лекция"],
  ["manage", "Управление курсами"],
  ["show", "Показ лекции"],
  ["deck", "Лекция"],
  ["teacher", "Материалы"],
  ["classroom", "Задание для аудитории"],
  ["program", "Программа курса"],
  ["materials", "Лекция"],
  ["topics", "Программа курса"],
  ["practice", "Тесты"],
  ["credits", "Источники"],
  ["sandbox", "Песочница"],
  ["lab", "Лаборатория"],
  ["reference", "Поиск по курсу"],
  ["saved", "Сохранённое"],
  ["course", "Курсы"],
]);

export function Platform({ hash }: { hash: string }) {
  const [mockEnabled] = useState(mockLoginEnabled);
  const [session, setSession] = useState<Session>(() =>
      mockEnabled ? readMockSession() : { user: null },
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
  const [profileReady, setProfileReady] = useState(!remote);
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
          bindSiteProfile(next);
          editorKey(); // Drop a credential left in this tab by another site account.
          setSession(next);
          setProfileReady(true);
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
        if (alive) {
          bindSiteProfile({ user: null });
          rememberEditor("");
          setHostStatus((e as Error).message);
          setProfileReady(true);
        }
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
  }, [path, title, section, query]);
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
  const switchProfile = (role: Profile | null) => {
    rememberEditor("");
    const result = setMockSession(role);
    setSession(result.session);
    setCompleted(readProgress(result.session.user?.id).completed);
    setHostStatus(
      result.saved
        ? ""
        : "Браузер запретил локальное хранение. Профиль действует до обновления страницы.",
    );
  };
  if (!profileReady)
    return (
      <main className="platform">
        <p role="status">Загрузка профиля…</p>
      </main>
    );
  return (
    <AccountContext.Provider
      key={mockEnabled ? (session.user?.id ?? "guest") : "host"}
      value={{
        session,
        lessonId: active === "lecture" ? Number(parts[1]) : undefined,
        onSwitch: mockEnabled ? switchProfile : undefined,
      }}
    >
      <HostSessionContext.Provider value={session}>
        {renderPage()}
      </HostSessionContext.Provider>
    </AccountContext.Provider>
  );
  function renderPage() {
    if (active === "manage")
      return (
        <main className="platform studio-mode">
          <Manage
            add={new URLSearchParams(query).get("add") ?? undefined}
            target={new URLSearchParams(query).get("course") ?? undefined}
          />
        </main>
      );
    if (active === "show")
      return (
        <main className="platform studio-mode projector-mode">
          {" "}
          <LectureShow
            key={parts[1]}
            id={parts[1]}
            step={Number(parts[2] ?? 0)}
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
            <span className="brand-emblem" aria-hidden="true">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M2 12C5 2 9 2 12 12S19 22 22 12" />
              </svg>
            </span>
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
              ...(hostConfig().menuExperiments !== false
                ? [["sandbox", "lab", "Опыты"]]
                : []),
              ...(hostConfig().menuTests !== false
                ? [["practice", "check", "Тесты"]]
                : []),
              ["saved", "save", "Сохранённое"],
              ["author", "edit", "Редактор"],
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
                      "plan",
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
            {active !== "classroom" && (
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
            )}
            <div className="breadcrumbs">
              <span>Учебная среда</span>
              <span>/</span>
              <strong>{title}</strong>
            </div>
            <AccountButton />
          </header>
          <main id="platform-main" tabIndex={-1} className="platform-main">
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
            ) : active === "course" ||
              active === "topics" ||
              active === "program" ? (
              <Courses
                id={
                  active === "program"
                    ? atomicId
                    : active === "topics"
                      ? generalId
                      : parts[1]
                }
                tab={new URLSearchParams(query).get("tab")}
                completed={completed}
              />
            ) : active === "materials" ? (
              <LecturePlan id={Number(parts[1])} atomic />
            ) : active === "plan" ? (
              <PublishedPlan key={parts[1]} id={parts[1] ?? ""} />
            ) : active === "classroom" ? (
              parts[1] ? (
                <Classroom
                  key={path}
                  code={parts[1]}
                  lecture={parts[2] === "lecture"}
                />
              ) : (
                <Courses />
              )
            ) : active === "credits" ? (
              <Credits />
            ) : active === "practice" ? (
              <>
                <Practice id={parts[1]} />
                <TeacherMaterials page="practice" />
              </>
            ) : active === "lecture" ? (
              section !== null ||
              new URLSearchParams(query).get("read") === "1" ? (
                <LessonPage
                  id={Number(parts[1])}
                  completed={completed}
                  onComplete={complete}
                  progressReady={progressReady}
                />
              ) : (
                <LecturePlan
                  id={Number(parts[1])}
                  actions={
                    <button
                      type="button"
                      disabled={!progressReady}
                      onClick={() => complete(Number(parts[1]))}
                    >
                      <Mark name="check" />
                      {completed.includes(Number(parts[1]))
                        ? "Изучено · снять отметку"
                        : "Отметить изученной"}
                    </button>
                  }
                />
              )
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
            ) : (
              <div className="empty-state">
                <h1>Страница не найдена</h1>
                <a href="#course" className="button primary">
                  Открыть курс
                </a>
              </div>
            )}
          </main>
        </div>
      </div>
    );
  }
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
        <a href="#topics">Общая физика</a>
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
        <a
          className="button"
          href={
            "#lecture/" + id + (fromCourse() ? "?course=" + fromCourse() : "")
          }
        >
          План лекции
        </a>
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
          <a key={s.title} href={withCourse(`#lecture/${id}?section=${i}`)}>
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
        <a href={withCourse("#lab/" + experiment.id)} className="button">
          В лабораторию
        </a>
      </div>
      <ExperimentPanel key={id} experiment={experiment} compact />
      <section className="control-example">
        <span className="eyebrow purple">КОНТРОЛЬНЫЙ ПРИМЕР</span>
        <p>{controlExamples[id]}</p>
      </section>
      <div className="related-models button-row">
        {relatedExperiments[id]
          .filter((key) => key !== experiment.id)
          .map((key) => (
            <a key={key} href={withCourse("#lab/" + key)} className="button">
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
      <p className="lesson-source">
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
          <a href={withCourse("#lecture/" + (id + 1))} className="button">
            Следующая лекция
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
          <a
            href={
              fromCourse() ? courseHref(fromCourse()!, "experiments") : "#lab"
            }
          >
            {fromCourse() ? "К опытам курса" : "Опыты"}
          </a>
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
                href={withCourse("#lab/" + key)}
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
