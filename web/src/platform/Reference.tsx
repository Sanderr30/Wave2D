import { notify, Feedback } from "./Notices";
import { useState, useRef, useEffect, type FormEvent } from "react";
import {
  searchLectures,
  useStudyCapabilities,
  type LectureSearchResult,
} from "./study";
import { hostConfig, profileKey } from "./host";
import { course, matchTerms, searchCourse } from "./course";
import { syllabus } from "./syllabus";
import { experiments, experimentById } from "./models";
import { workshops } from "./workshops";
import { quizzes } from "./assessment";
import { AssistantPanel } from "./AssistantPanel";
import { referenceContext } from "./assistantContext";
import { MarkdownWithMath } from "./MarkdownWithMath";
import { MathBlock } from "./MathBlock";
import { Curve } from "./slides/Visuals";
import { type Meta } from "./slides/deck";
import {
  type Course,
  allCourses,
  courseHref,
  itemKey,
  itemHref,
} from "./slides/courses";
import { usePublic } from "./slides/publicData";
import { Mark } from "./Mark";

const recentKey = () => profileKey("wave2d.search.recent");
function recent() {
  try {
    const stored = JSON.parse(localStorage.getItem(recentKey()) ?? "[]");
    if (Array.isArray(stored))
      return Array.from(
        new Set<string>(
          stored.filter(
            (q) => typeof q === "string" && q.trim() && q.length <= 500,
          ),
        ),
      ).slice(0, 6);
  } catch {
    /* Search still works with storage disabled. */
  }
  return [];
}

const suggestions = [
  "Интерференция",
  "Гармонические колебания",
  "Магнитное поле",
  "Туннелирование",
  "Уравнение Шрёдингера",
];
const questions = [
  "Почему меняется цвет тонкой плёнки?",
  "Как частица проходит через барьер?",
  "Когда возникает резонанс?",
  "От чего зависит период пружинного маятника?",
];
function Discovery({
  items,
  remove,
  choose,
  semantic,
}: {
  items: string[];
  remove: (value: string) => void;
  choose: (value: string) => void;
  semantic: boolean;
}) {
  const history = !semantic && items.length > 0;
  return (
    <div className="search-discovery">
      <section>
        <h2>
          {history
            ? "Недавние запросы"
            : semantic
              ? "Вопросы по курсу"
              : "Темы для поиска"}
        </h2>
        <ul className="query-history">
          {(history ? items : semantic ? questions : suggestions).map((q) => (
            <li key={q}>
              <button type="button" onClick={() => choose(q)}>
                <Mark name={history ? "clock" : "search"} />
                <span>{q}</span>
              </button>
              {history && (
                <button
                  type="button"
                  aria-label={"Удалить запрос «" + q + "»"}
                  onClick={() => remove(q)}
                >
                  <Mark name="close" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Опыты</h2>
        <div className="search-experiments">
          {["oscillator", "diffraction", "box"].map((id, i) => {
            const experiment = experimentById(id)!;
            return (
              <a key={id} href={"#lab/" + id}>
                <span className={"tiny-plot tone-" + i}>
                  <Curve model={experiment} />
                </span>
                <span>{experiment.title}</span>
                <Mark name="chevron" />
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function useMaterials(query: string) {
  const { data: decks } = usePublic<Meta[]>("public");
  const { data: courses } = usePublic<Course[]>("courses");
  const match = matchTerms(query);
  const programs = allCourses(courses);
  const owners = new Map<string, string | undefined>();
  for (const program of programs) {
    for (const item of program.items) {
      const key = itemKey(item);
      // Avoid choosing an arbitrary program when a material is shared.
      owners.set(key, owners.has(key) ? undefined : program.id);
    }
  }
  const visibleTest = (key: string) =>
    owners.has(key) ||
    (key.startsWith("deck/") && hostConfig().menuTests === true);
  const items = !query.trim()
    ? []
    : [
        ...programs.map((c) => ({
          href: courseHref(c.id),
          title: c.title,
          label: "Курс",
          icon: "book",
        })),
        ...syllabus
          .filter((l) => owners.has("lecture/atomic-" + l.id))
          .map((l) => ({
            href: "#materials/" + l.id,
            title: l.title,
            label: "Атомная физика · Лекция " + l.id,
            icon: "play",
          })),
        ...course
          .filter((l) => owners.has("lecture/" + l.id))
          .map((l) => ({
            href: "#lecture/" + l.id,
            title: l.title,
            label: "Общая физика · Лекция " + l.id,
            icon: "play",
          })),
        ...(decks ?? [])
          .filter(
            (d) =>
              !d.damaged && (d.kind !== "test" || visibleTest("deck/" + d.id)),
          )
          .map((d) => ({
            href: itemHref(
              { kind: "deck", id: d.id, format: d.kind },
              owners.get("deck/" + d.id),
            ),
            title: d.title,
            label: d.kind === "test" ? "Тест" : "Лекция",
            icon: d.kind === "test" ? "check" : "play",
          })),
        ...quizzes
          .filter((q) => visibleTest("practice/" + q.id))
          .map((q) => ({
            href: itemHref(
              { kind: "practice", id: q.id },
              owners.get("practice/" + q.id),
            ),
            title: q.title,
            label: "Тест",
            icon: "check",
          })),
        ...experiments.map((e) => ({
          href: "#lab/" + e.id,
          title: e.title,
          label: "Опыт · " + e.category,
          icon: "lab",
        })),
        ...workshops.map((e) => ({
          href: "#sandbox/" + e.id,
          title: e.title,
          label: "Опыт · " + e.category,
          icon: "lab",
        })),
        {
          href: "#sandbox/quantum",
          title: "Волновой пакет",
          label: "Опыт · Квантовая физика",
          icon: "lab",
        },
      ].filter((item) => match(item.title + " " + item.label));
  return { items, owners };
}
type ReferenceSearch =
  | { status: "idle" | "pending" }
  | { status: "success"; results: LectureSearchResult[] }
  | { status: "error"; message: string };

export function Reference() {
  const [historyItems, updateHistory] = useState(recent);
  const scope = profileKey("recent");
  const saveHistory = (items: string[]) => {
    updateHistory(items);
    try {
      localStorage.setItem(recentKey(), JSON.stringify(items));
    } catch {
      /* In memory only. */
    }
  };
  const [query, setQuery] = useState<string>(() =>
    typeof history.state?.wave2dSearch === "string" &&
    history.state?.searchScope === scope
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
  const { items: materials, owners } = useMaterials(semantic ? "" : query);
  const remember = () => {
    const clean = query.trim();
    if (semantic || !clean) return;
    saveHistory(
      [
        clean,
        ...historyItems.filter(
          (t) => t.toLocaleLowerCase("ru") !== clean.toLocaleLowerCase("ru"),
        ),
      ].slice(0, 6),
    );
  };
  const aiResults = search.status === "success";
  const results: (LectureSearchResult & { experiment?: string })[] = aiResults
    ? search.results.filter((r) =>
        owners.has(
          r.href
            .split("?")[0]
            .replace(/^#materials\//, "lecture/atomic-")
            .replace(/^#/, ""),
        ),
      )
    : semantic || !query.trim()
      ? []
      : searchCourse(query)
          .filter(({ lesson }) => owners.has("lecture/" + lesson.id))
          .map(({ lesson, section, index }) => ({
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
        { ...history.state, searchScope: scope, wave2dSearch: ai ? "" : value },
        "",
      );
    } catch {
      /* Optional history */
    }
  };

  const submitSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = query.trim();
    if (!semantic) {
      remember();
      return;
    }
    if (!available || !text || search.status === "pending") return;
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
    <div className="reference-page">
      <div className="reference-heading">
        <h1>Поиск</h1>
        <div
          className="catalog-switch search-methods"
          role="group"
          aria-label="Режим поиска"
        >
          {[false, true].map((ai) => (
            <button
              type="button"
              key={String(ai)}
              aria-pressed={semantic === ai}
              aria-disabled={ai && !available}
              title={ai && !available ? "ИИ-поиск не подключён" : undefined}
              onClick={() => {
                if (ai && !available) {
                  notify("ИИ-поиск не подключён", "info");
                  return;
                }
                if (semantic !== ai) {
                  mode(ai);
                  editQuery(query, ai);
                }
                input.current?.focus();
              }}
            >
              <Mark name={ai ? "ai" : "search"} />
              {ai ? "ИИ-поиск" : "По словам"}
            </button>
          ))}
        </div>
      </div>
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
      {search.status === "error" && <Feedback message={search.message} />}
      {!query.trim() && (
        <Discovery
          semantic={semantic}
          items={historyItems}
          choose={(q) => {
            editQuery(q);
            input.current?.focus();
          }}
          remove={(q) => saveHistory(historyItems.filter((item) => item !== q))}
        />
      )}
      <p className="results-count" role="status">
        {semantic
          ? search.status === "pending"
            ? "Ищем по смыслу…"
            : aiResults
              ? "Найдено по смыслу — " + results.length
              : ""
          : query.trim()
            ? "Найдено материалов — " + (results.length + materials.length)
            : ""}
      </p>
      {semantic && (assistant || hostAssistant) && aiResults && (
        <AssistantPanel
          label="Обсудить с ИИ"
          getContext={(question) => referenceContext(question, query)}
        />
      )}
      {materials.length > 0 && (
        <ul className="matched-materials">
          {materials.map((m) => (
            <li key={m.href}>
              <a href={m.href} onClick={remember}>
                <Mark name={m.icon} />
                <span>
                  <small>{m.label}</small>
                  {m.title}
                </span>
                <Mark name="chevron" />
              </a>
            </li>
          ))}
        </ul>
      )}
      <div className="reference-list">
        {results.map(({ href, title, label, text, formula, experiment }) => (
          <article key={href}>
            <div className="topic-label">{label}</div>
            <h2>
              <a href={href} onClick={remember}>
                {title}
              </a>
            </h2>
            <MarkdownWithMath text={text} />
            {formula && <MathBlock value={formula} />}
            {experiment && (
              <a
                onClick={remember}
                className="text-button"
                href={`#lab/${experiment}`}
              >
                Открыть связанный эксперимент
              </a>
            )}
          </article>
        ))}
      </div>
      {query.trim() &&
        (!semantic || aiResults) &&
        !materials.length &&
        results.length === 0 && (
          <div className="empty-state">
            <h2>Ничего не нашлось</h2>
            <p>
              {aiResults
                ? "Попробуйте переформулировать запрос."
                : "Попробуйте название явления или короткий термин."}
            </p>
          </div>
        )}
    </div>
  );
}
