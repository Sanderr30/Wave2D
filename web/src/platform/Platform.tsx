import { usePublic } from "./slides/publicData";
import { Notices, useNotice } from "./Notices";
import { Classroom } from "./Classroom";
import {
  atomicId,
  allCourses,
  itemKey,
  type Course,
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
import { PublishedDeck } from "./slides/PublishedDeck";
import { Practice } from "./Practice";
import { Reference } from "./Reference";
import { sourceHref } from "./syllabus";
import { AccountButton, AccountContext } from "./HostTools";
import {
  mockLoginEnabled,
  clearOldAccess,
  serverAccess,
  type AccessStatus,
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
import { ExperimentLibrary } from "./ExperimentLibrary";
import { Sandbox } from "./WorkshopScene";
import { useEffect, useMemo, useRef, useState } from "react";
import { course, relatedExperiments, controlExamples } from "./course";
import { experimentById } from "./models";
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
  ["sandbox", "Опыты"],
  ["lab", "Опыты"],
  ["reference", "Поиск по курсу"],
  ["saved", "Сохранённое"],
  ["course", "Курсы"],
]);

export function Platform({ hash }: { hash: string }) {
  const [access, setAccess] = useState<AccessStatus>();
  const mockEnabled = !!access?.mock && mockLoginEnabled();
  const [session, setSession] = useState<Session>({ user: null }),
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
  const [profileReady, setProfileReady] = useState(false);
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
  // Keep participants on the exact origin in their QR, even on the same
  // laptop. Only an explicit editor route should go to the local workspace.
  const presenterLink =
    access?.localPresenter && mockLoginEnabled() && active !== "classroom"
      ? "http://127.0.0.1:" + (location.port || "80") + "/#author"
      : undefined;
  const canEdit = !!session.user && access?.role === "admin";
  const canPresent = canEdit || (!!session.user && access?.role === "teacher");
  // Recheck on entering a lecture or a test, not on every slide change.
  const key =
    active === "materials"
      ? "lecture/atomic-" + Number(parts[1])
      : active === "lecture"
        ? "lecture/" + Number(parts[1])
        : active === "show"
          ? "lecture/" + parts[1]
          : active === "practice" && parts[1]
            ? "practice/" + parts[1]
            : "";
  const gate = !!key && !canPresent && !!access?.enabled;
  const listing = usePublic<Course[]>(
    gate ? "courses" : undefined,
    active + key,
  );
  const scope = fromCourse();
  const available =
    !gate ||
    allCourses(listing.data).some(
      (c) =>
        (!scope || c.id === scope) && c.items.some((i) => itemKey(i) === key),
    );

  const ready = profileReady && (!gate || (!!listing.data && available));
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
        clearOldAccess();
        const grants = await serverAccess().catch(() => undefined);
        if (!alive) return;
        if (
          grants?.localPresenter &&
          mockLoginEnabled() &&
          /^#(author|manage|teacher)(\?|$)/.test(location.hash)
        ) {
          const local = new URL(location.href);
          local.hostname = "127.0.0.1";
          location.replace(local);
          return;
        }
        setAccess(grants);
        if (remote) {
          const profile = await remote.session();
          const next: Session = {
            ...profile,
            user: profile.user
              ? {
                  ...profile.user,
                  role: grants?.isu ? grants.role : profile.user.role,
                }
              : null,
          };

          if (!alive) return;
          bindSiteProfile(next);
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
        } else {
          const next: Session =
            grants?.mock && mockLoginEnabled()
              ? readMockSession()
              : grants?.isu
                ? {
                    user: {
                      id: "isu-" + grants.isu,
                      name: "ИСУ " + grants.isu,
                      role: grants.role,
                    },
                  }
                : { user: null };
          if (grants?.isu) bindSiteProfile(next);
          setSession(next);
          setCompleted(readProgress(next.user?.id).completed);
          setProfileReady(true);
        }
      } catch (e) {
        if (alive) {
          bindSiteProfile({ user: null });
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
    if (!progressReady || !ready) return;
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
  }, [path, progressReady, completed, remote, session, ready]);
  useEffect(() => {
    setLanguage("ru");
  }, []);
  useEffect(() => {
    setMenu(false);
    document.title = `${title} · Wave2D`;
    if (!ready) return;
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
  }, [path, title, section, query, ready]);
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
    clearOldAccess();
    const result = setMockSession(role);
    setSession(result.session);
    setAccess((current) =>
      current?.mock ? { ...current, role: role ?? "guest" } : current,
    );
    setCompleted(readProgress(result.session.user?.id).completed);
    setHostStatus(
      result.saved
        ? ""
        : "Браузер запретил локальное хранение. Профиль действует до обновления страницы.",
    );
  };
  useNotice(hostStatus);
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
        canEdit,
        canPresent,
        publicURL: access?.publicURL,
        presenterLink,
        isu: access?.isu,
        serverEnabled: !!access?.enabled,
        accessUnavailable: !access && mockLoginEnabled(),
        legacyArchive: access?.legacyArchive,
        lessonId: active === "lecture" ? Number(parts[1]) : undefined,
        onSwitch: mockEnabled ? switchProfile : undefined,
      }}
    >
      <HostSessionContext.Provider value={session}>
        <Notices />
        {renderPage()}
      </HostSessionContext.Provider>
    </AccountContext.Provider>
  );
  function renderPage() {
    if (gate && (!listing.data || !available)) {
      return (
        <main className="platform studio-mode">
          <header className="studio-bar">
            <a
              className="studio-btn"
              href={scope ? courseHref(scope) : "#course"}
            >
              {scope ? "К курсу" : "К курсам"}
            </a>
            <AccountButton />
          </header>
          <section className="access-panel">
            <h1 role="status">
              {listing.error
                ? "Не удалось загрузить курс"
                : listing.data
                  ? "Материал недоступен"
                  : "Загрузка…"}
            </h1>
            {listing.error && (
              <button className="studio-btn" onClick={() => location.reload()}>
                Повторить
              </button>
            )}
          </section>
        </main>
      );
    }
    if (
      !canEdit &&
      (active === "author" || active === "manage" || active === "teacher")
    ) {
      return (
        <main className="platform studio-mode">
          <header className="studio-bar">
            <a className="studio-btn" href="#course">
              К курсам
            </a>
            <AccountButton />
          </header>
          <section className="access-panel">
            <Mark name="edit" />
            <h1>
              {access
                ? "Редактор доступен администратору"
                : "Не удалось проверить доступ"}
            </h1>
            {presenterLink && (
              <a className="studio-btn primary" href={presenterLink}>
                Вход для ведущего
              </a>
            )}
            {mockEnabled && (
              <button
                type="button"
                className="studio-btn primary"
                onClick={() => switchProfile("admin")}
              >
                Войти как администратор
              </button>
            )}
            {!access && (
              <button className="studio-btn" onClick={() => location.reload()}>
                Повторить
              </button>
            )}
          </section>
        </main>
      );
    }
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
            <PublishedDeck key={path} id={parts[1] ?? ""} />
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
              ...(hostConfig().menuTests === true
                ? [["practice", "quiz", "Тесты"]]
                : []),
              ["saved", "save", "Сохранённое"],
              ...(canEdit ? [["author", "edit", "Редактор"]] : []),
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
            {(active === "sandbox" || active === "lab") &&
            !parts[1] &&
            !new URLSearchParams(query).has("run") ? (
              <ExperimentLibrary
                key={hash}
                graphs={active === "lab"}
                query={query}
              />
            ) : active === "teacher" ? (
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
          <p className="eyebrow accent-caption">ПОПРОБУЙТЕ САМИ</p>
          <h2>{experiment.title}</h2>
          <p>{experiment.description}</p>
        </div>
        <a href={withCourse("#lab/" + experiment.id)} className="button">
          В лабораторию
        </a>
      </div>
      <ExperimentPanel key={id} experiment={experiment} compact />
      <section className="control-example">
        <span className="eyebrow accent-caption">КОНТРОЛЬНЫЙ ПРИМЕР</span>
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
  const e = id ? experimentById(id) : null;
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
  return <ExperimentLibrary graphs query="" />;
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
          <div className="eyebrow accent-caption">ВАШИ ЭКСПЕРИМЕНТЫ</div>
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
