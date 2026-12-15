import { Mark } from "../Mark";
import { AccountButton, AccountContext } from "../HostTools";
import { matchTerms } from "../course";
import { CopyLink, sharedLink } from "../CopyLink";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useNotice, Feedback } from "../Notices";
import { Stamp, RevisionDelete } from "./Dialogs";
import { Icon, Modal } from "./Visuals";
import { quantity } from "./CourseArt";
import { LectureTestsDialog } from "./LectureTestsDialog";
import { validId, type Meta, type SaveMode } from "./deck";
import { slidesAPI, SlideError } from "./storage";
import { uniqueId } from "../id";
import {
  allCourses,
  sectionOf,
  courseHref,
  atomicId,
  generalId,
  arrangeCourse,
  assignTests,
  removeMaterial,
  catalog,
  itemKey,
  localCourses,
  volatileCourse,
  keepCourse,
  dropCourse,
  newCourse,
  type Item,
  type Course,
  type CourseDraft,
  type Resource,
} from "./courses";

function clone(c: CourseDraft): CourseDraft {
  return {
    ...newCourse(),
    title: (c.title + " · копия").slice(0, 160),
    items: c.items,
  };
}
function restored(d: CourseDraft, current?: Course) {
  if (d.pending && d.pending.mutation === current?.mutation) {
    try {
      dropCourse(d);
    } catch {
      /* The server has the acknowledged operation. */
    }
    return newCourse(current);
  }
  return d;
}
export function Manage({ add, target }: { add?: string; target?: string }) {
  const [error, warn] = useState("");
  const [refresh, load] = useState(0);
  const [list, set] = useState<{ decks: Meta[]; courses: Course[] }>();
  const [entry, choose] = useState<{ draft: CourseDraft; local: boolean }>();
  const local = localCourses();
  const back = add ? "#author" : "#course";
  const toAdd =
    add && validId.test(add)
      ? list?.decks.find((d) => d.id === add && !d.damaged)
      : undefined;
  useEffect(() => {
    let live = true;
    warn("");
    Promise.all([
      slidesAPI<Meta[]>("editor"),
      slidesAPI<Course[]>("editor-courses"),
    ])
      .then(([decks, courses]) => {
        if (live) set({ decks, courses: allCourses(courses) });
      })
      .catch((e) => {
        if (live) {
          warn(e.message);
        }
      });
    return () => {
      live = false;
    };
  }, [refresh]);
  function edit(d: CourseDraft, local = false) {
    warn("");
    const current = list?.courses.find((c) => c.id === d.id);
    let next = restored(d, current);
    let changed = local && next === d;
    if (
      toAdd &&
      next.items.length >= 100 &&
      !next.items.some((t) => t.id === toAdd.id && t.kind === "deck")
    ) {
      warn(
        "В курсе уже 100 материалов. Уберите один, чтобы добавить презентацию.",
      );
      return;
    }
    if (
      toAdd &&
      !next.items.some((t) => t.id === toAdd.id && t.kind === "deck")
    ) {
      const extra: Item = { kind: "deck", id: toAdd.id };
      next = {
        ...next,
        items: [...next.items, extra],
        token: uniqueId(),
        pending: undefined,
        updated: Date.now(),
      };
      changed = true;
      next = keepCourse(next, d);
    }
    choose({ draft: next, local: changed });
  }
  const routed = useRef(false);
  useEffect(() => {
    if (!list || !target || routed.current) return;
    routed.current = true;
    const cached = local.drafts.find((c) => c.id === target);
    const course = list.courses.find((c) => c.id === target);
    if (cached) edit(cached, true);
    else if (course && !course.damaged) edit(newCourse(course));
    else warn("Курс не найден. Выберите курс из списка.");
  }, [list, target]);
  function done() {
    choose(undefined);
    set(undefined);
    load((x) => x + 1);
    if (add || target) location.hash = "manage";
  }
  if (entry && list)
    return (
      <CourseBuilder
        key={entry.draft.localId}
        first={entry.draft}
        firstDirty={entry.local}
        resources={catalog(list.decks)}
        close={done}
        initialError=""
      />
    );
  return (
    <div className="manager">
      <header className="studio-bar">
        <a className="studio-btn" href={back}>
          <Icon name="back" />
          {add ? "В редактор" : "К курсам"}
        </a>
        <strong>Управление курсами</strong>
        <AccountButton />
      </header>
      <div className="manager-list">
        {!list ? (
          error ? (
            <p role="alert">
              {error}{" "}
              <button
                className="studio-link"
                onClick={() => load((x) => x + 1)}
              >
                Повторить
              </button>
            </p>
          ) : (
            <p role="status">Загрузка курсов…</p>
          )
        ) : (
          <>
            <div className="manager-heading">
              <h1>{toAdd ? "Добавить в курс" : "Мои курсы"}</h1>
              <button
                className="studio-btn primary"
                onClick={() => edit(newCourse())}
              >
                <Icon name="plus" />
                Создать курс
              </button>
            </div>
            {toAdd && <p>{toAdd.title}</p>}
            <Feedback message={error} />
            {local.damaged && (
              <Feedback message="Часть черновиков на устройстве недоступна." />
            )}
            {local.drafts.length > 0 && (
              <section>
                <h2>На устройстве</h2>
                {local.drafts.map((d) => (
                  <div key={d.localId} className="course-draft">
                    <button
                      className="studio-item"
                      onClick={() => edit(d, true)}
                    >
                      <b>{d.title || "Без названия"}</b>
                      <span>
                        {volatileCourse(d)
                          ? "Не записан на устройстве"
                          : d.pending
                            ? "Нет подтверждения"
                            : "Черновик"}{" "}
                        · {new Date(d.updated).toLocaleString("ru-RU")}
                      </span>
                    </button>
                    <button
                      className="studio-icon-btn"
                      disabled={!!d.pending}
                      title={
                        d.pending
                          ? "Сначала проверьте сохранение"
                          : "Удалить локальную копию"
                      }
                      aria-label={"Удалить локальную копию «" + d.title + "»"}
                      onClick={() => {
                        if (!confirm("Удалить черновик с этого устройства?"))
                          return;
                        try {
                          dropCourse(d);
                          load((x) => x + 1);
                        } catch {
                          warn("Не удалось удалить черновик.");
                        }
                      }}
                    >
                      <Icon name="trash" />
                    </button>
                  </div>
                ))}
              </section>
            )}
            {list.courses.length > 0 ? (
              <section aria-label="Курсы">
                {local.drafts.length > 0 && <h2>На сервере</h2>}
                {list.courses.map((c) => (
                  <button
                    key={c.id}
                    className="studio-item managed-course"
                    onClick={() =>
                      edit(c.damaged ? clone(newCourse(c)) : newCourse(c))
                    }
                  >
                    <b>{c.title}</b>
                    <span>
                      {!c.revision
                        ? "Встроенный курс"
                        : c.damaged
                          ? "Открыть копию v" + c.revision
                          : c.published
                            ? "Опубликован v" + c.published
                            : "Черновик"}{" "}
                      ·{" "}
                      {quantity(c.items.length, [
                        "материал",
                        "материала",
                        "материалов",
                      ])}
                    </span>
                    <Icon name="next" />
                  </button>
                ))}
              </section>
            ) : (
              <p className="subtle">Добавьте в курс лекции, тесты и опыты.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function CourseBuilder({
  first,
  firstDirty,
  resources,
  close,
  initialError,
}: {
  first: CourseDraft;
  firstDirty: boolean;
  resources: Resource[];
  close: () => void;
  initialError: string;
}) {
  const [draft, set] = useState(first);
  const [dirty, mark] = useState(firstDirty);
  const [busy, wait] = useState(false);
  const [message, tell] = useState("");
  const [error, warn] = useState(initialError);
  const [disk, failed] = useState(volatileCourse(first));
  const [history, browse] = useState(false);
  const [lecture, chooseLecture] = useState<Item>();
  const [conflict, block] = useState(false);
  const [search, query] = useState("");
  const [kind, pick] = useState("");
  const [program, filterProgram] = useState("");
  const programTop = useRef<HTMLElement>(null);
  const libraryTop = useRef<HTMLElement>(null);
  const lock = useRef(false);
  const builder = useRef<HTMLDivElement>(null);
  const lookup = new Map(resources.map((r) => [itemKey(r), r]));
  const included = new Set(draft.items.map(itemKey));
  const match = matchTerms(search);
  const matches = resources.filter(
    (r) =>
      (!kind ||
        (kind === "deck" ? r.kind === "deck" : sectionOf(r) === kind)) &&
      match(r.title + " " + r.description),
  );
  const numbered = draft.items.map((it, i) => ({
    it,
    i,
    r: lookup.get(itemKey(it)),
  }));
  const stale = numbered.filter(
    ({ it, r }) =>
      it.tests?.length &&
      (!r ||
        sectionOf(r) !== "lectures" ||
        it.tests.some((k) => {
          const test = lookup.get(k);
          return !test || sectionOf(test) !== "tests";
        })),
  );
  const sections = [
    ["lectures", "Лекции"],
    ["tests", "Тесты"],
    ["experiments", "Опыты"],
  ] as const;
  const tabs = sections
    .map(([key, label]) => ({
      key,
      label,
      count: numbered.filter(({ r }) => r && sectionOf(r) === key).length,
    }))
    .filter((t) => t.count);
  const showTabs = numbered.length > 8 && tabs.length > 1;
  const activeSection =
    showTabs && tabs.some((t) => t.key === program) ? program : "";
  const visible = activeSection
    ? numbered.filter(({ r }) => r && sectionOf(r) === activeSection)
    : numbered;
  const publicUrl = courseHref(draft.id);
  const { publicURL } = useContext(AccountContext);
  useNotice(message, "success");
  useNotice(conflict ? undefined : error);
  useNotice(
    disk
      ? "Черновик курса не записан на устройстве. Сохраните его на сервере."
      : "",
  );
  const missing = draft.items.some(
    (it) => !it.hidden && !lookup.get(itemKey(it))?.available,
  );
  // The publish and save buttons stay pinned while the library scrolls.
  // Reveal the new public link or the recovery action, even on a phone.
  useLayoutEffect(() => {
    if (error || draft.published) builder.current?.scrollTo(0, 0);
  }, [draft.published, error]);
  useEffect(() => {
    if (!dirty || !disk) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, disk]);
  function leave() {
    if (busy) return;
    if (dirty && disk && !confirm("Изменения не сохранены. Выйти?")) return;
    close();
  }
  function record(next: CourseDraft) {
    next = keepCourse(next, draft);
    failed(volatileCourse(next));
    set(next);
    mark(true);
    return next;
  }
  function change(update: Partial<CourseDraft>) {
    if (lock.current) return;
    record({
      ...draft,
      ...update,
      token: uniqueId(),
      updated: Date.now(),
      pending: undefined,
    });
    if (!conflict) warn("");
    tell("");
  }
  function remove(key: string) {
    if (
      draft.items.some((i) => i.tests?.includes(key)) &&
      !confirm(
        "Убрать тест из курса и отвязать его от всех лекций этого курса?",
      )
    )
      return;
    change({ items: removeMaterial(draft.items, key) });
  }
  function toggle(resource: Resource) {
    const key = itemKey(resource);
    if (included.has(key)) remove(key);
    else
      change({
        items: [...draft.items, { id: resource.id, kind: resource.kind }],
      });
  }
  async function push(mode: SaveMode, copy = false) {
    if (lock.current) return;
    if (
      mode === "unpublish" &&
      !confirm(
        draft.id === generalId || draft.id === atomicId
          ? "Вернуть исходную программу? Студенты снова увидят все материалы встроенного курса."
          : "Снять курс с публикации? Материалы, опубликованные только в этом курсе, станут недоступны.",
      )
    )
      return;
    lock.current = true;
    wait(true);
    tell("");
    warn("");
    const base = copy ? clone(draft) : draft;
    const mutation =
      base.pending?.mode === mode ? base.pending.mutation : uniqueId();
    const sent = record({
      ...base,
      pending: { mode, mutation },
      token: uniqueId(),
    });
    const path = "editor-courses/" + sent.id;
    try {
      let result: Course;
      try {
        result = await slidesAPI<Course>(
          path,
          {
            title: sent.title,
            items: sent.items,
            base: sent.revision,
            mode,
            mutation,
          },
          "PUT",
        );
      } catch (e) {
        if (!(e instanceof SlideError) || e.status !== 0) throw e;
        const current = await slidesAPI<Course>(path).catch(() => undefined);
        if (current?.mutation !== mutation) throw e;
        result = current;
      }
      if (
        result.mutation !== mutation ||
        result.revision !== sent.revision + (result.unchanged ? 0 : 1)
      )
        throw new Error("Сохранение не подтверждено.");
      try {
        dropCourse(sent);
        if (copy) dropCourse(draft);
      } catch {
        /* Keep a backup if removal failed. */
      }
      set(newCourse(result));
      failed(false);
      mark(false);
      block(false);
      tell(
        mode === "publish"
          ? "Курс опубликован"
          : mode === "unpublish"
            ? "Публикация снята"
            : "Курс сохранён",
      );
    } catch (e) {
      if (e instanceof SlideError) {
        block(e.status === 409);
      }
      warn((e as Error).message);
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  return (
    <div className="manager">
      <header className="studio-bar course-actions">
        <button className="studio-btn" disabled={busy} onClick={leave}>
          <Icon name="back" />
          Мои курсы
        </button>
        <span className="studio-state" role="status">
          {busy
            ? "Сохранение…"
            : dirty
              ? disk
                ? "Не сохранено"
                : "На устройстве"
              : draft.revision
                ? draft.published === draft.revision
                  ? "Опубликован"
                  : "Черновик сохранён"
                : draft.id === atomicId || draft.id === generalId
                  ? "Встроенный курс"
                  : "Новый курс"}
        </span>
        {draft.revision > 0 && (
          <button
            className="studio-link course-history"
            aria-label="Версии"
            title="Версии"
            disabled={busy}
            onClick={() => browse(true)}
          >
            <Icon name="history" />
            <span>Версии</span>
          </button>
        )}
        <div className="studio-primary">
          <button
            className="studio-btn"
            disabled={
              busy ||
              !draft.title.trim() ||
              conflict ||
              (!dirty && !!draft.revision)
            }
            onClick={() => void push("draft")}
          >
            <Icon name="save" />
            Сохранить
          </button>
          <button
            className="studio-btn primary"
            disabled={
              busy ||
              !draft.title.trim() ||
              !draft.items.length ||
              missing ||
              conflict ||
              (!dirty &&
                draft.published === draft.revision &&
                !!draft.published)
            }
            onClick={() => void push("publish")}
          >
            {draft.published ? "Обновить публикацию" : "Опубликовать"}
          </button>
        </div>
        <AccountButton locked={busy || (dirty && !!disk)} />
      </header>
      {lecture && (
        <LectureTestsDialog
          lecture={lecture}
          resources={lookup}
          included={included}
          close={() => chooseLecture(undefined)}
          apply={(tests) => {
            const items = assignTests(draft.items, itemKey(lecture), tests);
            if (items !== draft.items) change({ items });
            chooseLecture(undefined);
          }}
        />
      )}
      {history && (
        <ProgramHistory
          draft={draft}
          lookup={lookup}
          close={() => browse(false)}
          canRestore={!dirty && !conflict}
          canCopy={!dirty || !disk}
          restore={(v, copy) => {
            if (copy) {
              const next = clone(newCourse(v));
              record({
                ...next,
                title: (v.title + " · v" + v.revision).slice(0, 160),
              });
              block(false);
              warn("");
              tell("");
            } else change({ title: v.title, items: v.items });
            browse(false);
          }}
        />
      )}
      <div className="course-builder" ref={builder}>
        <input
          className="course-name"
          aria-label="Название курса"
          placeholder="Название курса"
          disabled={busy}
          maxLength={160}
          value={draft.title}
          onChange={(e) => change({ title: e.target.value })}
        />
        {error && conflict && (
          <p className="studio-notice" role="alert">
            {error}{" "}
            {conflict && (
              <button
                className="studio-btn"
                onClick={() => void push("draft", true)}
              >
                Сохранить копию
              </button>
            )}
          </p>
        )}
        {draft.published > 0 && (
          <div className="attempt-actions">
            <a
              className="studio-link"
              href={publicUrl}
              onClick={(event) => {
                if (
                  busy ||
                  (dirty && disk && !confirm("Изменения не сохранены. Выйти?"))
                )
                  event.preventDefault();
              }}
            >
              Открыть курс · v{draft.published}
            </a>
            <CopyLink
              address={sharedLink(publicUrl, publicURL)}
              label="Адрес курса"
              className="studio-link"
            />
            <button
              className="studio-link"
              onClick={() => void push("unpublish")}
              disabled={busy || conflict}
            >
              Снять с публикации
            </button>
          </div>
        )}
        <div className="course-columns">
          <section ref={programTop} aria-label="Программа курса">
            <div className="builder-heading">
              <h2>Программа · {draft.items.length}</h2>
              <button
                type="button"
                className="studio-link course-jump"
                onClick={() =>
                  libraryTop.current?.scrollIntoView({ block: "start" })
                }
              >
                К библиотеке <Icon name="down" />
              </button>
            </div>
            {showTabs && (
              <div
                className="model-filters"
                role="group"
                aria-label="Состав курса"
              >
                <button
                  type="button"
                  className="studio-btn"
                  aria-pressed={!activeSection}
                  onClick={() => filterProgram("")}
                >
                  Все
                </button>
                {tabs.map(({ label, key, count }) => (
                  <button
                    type="button"
                    key={key}
                    className="studio-btn"
                    aria-pressed={activeSection === key}
                    onClick={() => filterProgram(key)}
                  >
                    {label} · {count}
                  </button>
                ))}
              </div>
            )}
            {!draft.items.length && (
              <p className="empty-course">Выберите материалы в библиотеке.</p>
            )}
            {missing && (
              <p className="slide-error">
                В программе есть черновики. Опубликуйте их или уберите из курса.
              </p>
            )}
            {stale.length > 0 && (
              <p className="slide-error">
                Состав библиотеки изменился.{" "}
                <button
                  className="studio-link"
                  disabled={busy}
                  onClick={() => {
                    let items = draft.items;
                    for (const { it, r } of stale) {
                      const tests =
                        r && sectionOf(r) === "lectures"
                          ? (it.tests ?? []).flatMap((k) => lookup.get(k) ?? [])
                          : [];
                      items = assignTests(items, itemKey(it), tests);
                    }
                    change({ items });
                  }}
                >
                  Убрать устаревшие связи
                </button>
              </p>
            )}
            <ol className="course-sequence">
              {visible.map(({ it, i, r }, row) => {
                const tests =
                  it.tests?.map((k) => lookup.get(k)?.title ?? "Недоступен") ??
                  [];
                return (
                  <li key={itemKey(it)}>
                    <span>{row + 1}</span>
                    <div>
                      <b>{r?.title || "Материал недоступен"}</b>
                      <small>
                        {r?.description}
                        {it.hidden ? " · Скрыто" : ""}
                      </small>
                      <button
                        className="studio-link visibility-action"
                        disabled={busy}
                        type="button"
                        onClick={() =>
                          change({
                            items: draft.items.map((item) =>
                              item === it
                                ? { ...item, hidden: !item.hidden }
                                : item,
                            ),
                          })
                        }
                      >
                        {it.hidden
                          ? "Показать студентам"
                          : "Скрыть от студентов"}
                      </button>
                      {r && sectionOf(r) === "lectures" && (
                        <button
                          className="studio-link assign-tests"
                          type="button"
                          disabled={busy}
                          aria-haspopup="dialog"
                          aria-label={"Тесты к лекции «" + r.title + "»"}
                          title={tests.join(", ") || "Добавить тест к лекции"}
                          onClick={() => chooseLecture(it)}
                        >
                          {tests.length ? (
                            <Mark name="quiz" />
                          ) : (
                            <Icon name="plus" />
                          )}
                          <span>
                            {tests.length === 0
                              ? "Добавить тест"
                              : tests.length === 1
                                ? "Тест · " + tests[0]
                                : "Тесты · " + tests.length}
                          </span>
                        </button>
                      )}
                    </div>
                    <button
                      className="studio-icon-btn"
                      disabled={busy || !row}
                      aria-label={"Поднять материал " + (row + 1)}
                      onClick={() =>
                        change({
                          items: arrangeCourse(
                            draft.items,
                            i,
                            visible[row - 1].i,
                          ),
                        })
                      }
                    >
                      <Icon name="up" />
                    </button>
                    <button
                      className="studio-icon-btn"
                      disabled={busy || row === visible.length - 1}
                      aria-label={"Опустить материал " + (row + 1)}
                      onClick={() =>
                        change({
                          items: arrangeCourse(
                            draft.items,
                            i,
                            visible[row + 1].i,
                          ),
                        })
                      }
                    >
                      <Icon name="down" />
                    </button>
                    <button
                      className="studio-icon-btn"
                      disabled={busy}
                      aria-label={"Убрать материал " + (row + 1)}
                      onClick={() => remove(itemKey(it))}
                    >
                      <Icon name="close" />
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
          <section ref={libraryTop} aria-label="Библиотека материалов">
            <button
              type="button"
              className="studio-link course-jump"
              onClick={() =>
                programTop.current?.scrollIntoView({ block: "start" })
              }
            >
              К программе <Icon name="up" />
            </button>
            <div className="builder-library-head">
              <h2>Библиотека</h2>
              <div>
                {(["lecture", "test"] as const).map((type) => (
                  <button
                    type="button"
                    className="studio-btn"
                    key={type}
                    disabled={busy || (dirty && disk) || !draft.title.trim()}
                    onClick={() => {
                      if (
                        !draft.revision &&
                        !dirty &&
                        !draft.items.length &&
                        volatileCourse(record(draft))
                      )
                        return;
                      location.hash =
                        "author?new=" + type + "&course=" + draft.id;
                    }}
                  >
                    <Icon name="plus" />
                    {type === "test" ? "Новый тест" : "Новая лекция"}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="search"
              className="studio-input"
              aria-label="Поиск материалов"
              placeholder="Поиск по названию"
              value={search}
              onChange={(e) => query(e.target.value)}
            />
            <div
              className="model-filters"
              role="group"
              aria-label="Показать в библиотеке"
            >
              {[
                ["", "Все"],
                ["deck", "Мои"],
                ["lectures", "Лекции"],
                ["tests", "Тесты"],
                ["experiments", "Опыты"],
              ].map(([value, label]) => (
                <button
                  className="studio-btn"
                  key={value}
                  aria-pressed={kind === value}
                  onClick={() => pick(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {!matches.length && <p role="status">Материалов нет</p>}
            {matches.map((r) => {
              const active = included.has(itemKey(r));
              return (
                <button
                  key={itemKey(r)}
                  className="resource-entry"
                  disabled={busy || (!active && included.size >= 100)}
                  aria-pressed={active}
                  onClick={() => toggle(r)}
                >
                  <div>
                    <b>{r.title}</b>
                    <small>{r.description}</small>
                  </div>
                  <Icon name={active ? "check" : "plus"} />
                </button>
              );
            })}
          </section>
        </div>
      </div>
    </div>
  );
}

function ProgramHistory({
  draft,
  lookup,
  canRestore,
  canCopy,
  restore,
  close,
}: {
  draft: CourseDraft;
  lookup: Map<string, Resource>;
  canRestore: boolean;
  canCopy: boolean;
  restore: (v: Course, copy: boolean) => void;
  close: () => void;
}) {
  const [list, set] = useState<Course[]>();
  const [index, select] = useState(0);
  const [error, warn] = useState("");
  useEffect(() => {
    let live = true;
    slidesAPI<Course[]>("editor-courses/" + draft.id + "/history")
      .then((data) => {
        if (live) set(data);
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [draft.id]);
  const active = list?.[index];
  return (
    <Modal title="Версии курса" close={close} wide>
      {error ? (
        <p role="alert">{error}</p>
      ) : !active ? (
        <p role="status">
          {list ? "Сохранённых версий нет." : "Загрузка версий…"}
        </p>
      ) : (
        <div className="version-browser">
          <div className="version-list">
            {list?.map((v, i) => (
              <button
                key={v.revision}
                className="studio-item"
                aria-pressed={i === index}
                onClick={() => select(i)}
              >
                <Stamp
                  title={
                    "Версия " +
                    v.revision +
                    (list[0].published === v.revision ? " · опубликована" : "")
                  }
                  meta={v.title}
                  time={v.updated}
                />
              </button>
            ))}
          </div>
          <div className="version-inspect">
            <h3>{active.title}</h3>
            <ol className="version-preview">
              {active.items.map((it) => (
                <li key={itemKey(it)}>
                  {lookup.get(itemKey(it))?.title ?? "Материал недоступен"}
                  {it.tests?.map((k) => (
                    <small key={k}>
                      Тест · {lookup.get(k)?.title ?? "Недоступен"}
                    </small>
                  ))}
                </li>
              ))}
            </ol>
            <div className="studio-doc-tools">
              <button
                className="studio-btn"
                disabled={!canRestore || active.revision === draft.revision}
                onClick={() => restore(active, false)}
              >
                Вернуть в черновик
              </button>
              <button
                className="studio-btn primary"
                disabled={!canCopy}
                onClick={() => restore(active, true)}
              >
                Открыть копию
              </button>
              {list?.[0] && (
                <RevisionDelete
                  key={active.revision}
                  path={"editor-courses/" + draft.id}
                  head={list[0]}
                  revision={active.revision}
                  removed={() => {
                    set(list.filter((v) => v.revision !== active.revision));
                    select(0);
                  }}
                />
              )}
            </div>
            {!canRestore && (
              <p>Перед восстановлением сохраните текущие изменения.</p>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
