import { matchTerms } from "../course";
import { CopyLink, sharedLink } from "../CopyLink";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Access, Stamp } from "./Dialogs";
import { Icon, Modal } from "./Visuals";
import { validId, type Meta, type SaveMode } from "./deck";
import { slidesAPI, editorKey, rememberEditor, SlideError } from "./storage";
import { uniqueId } from "../id";
import {
  arrangeCourse,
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
export function Manage({ add }: { add?: string }) {
  const [credential, login] = useState(editorKey);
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
    if (!credential) return;
    let live = true;
    warn("");
    Promise.all([
      slidesAPI<Meta[]>("editor", credential),
      slidesAPI<Course[]>("editor-courses", credential),
    ])
      .then(([decks, courses]) => {
        if (live) set({ decks, courses });
      })
      .catch((e) => {
        if (live) {
          if (e instanceof SlideError && e.status === 401) {
            rememberEditor("");
            login("");
          } else warn(e.message);
        }
      });
    return () => {
      live = false;
    };
  }, [credential, refresh]);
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
  function done() {
    choose(undefined);
    set(undefined);
    load((x) => x + 1);
    if (add) location.hash = "manage";
  }
  if (entry && list)
    return (
      <CourseBuilder
        key={entry.draft.localId}
        first={entry.draft}
        firstDirty={entry.local}
        resources={catalog(list.decks)}
        credential={credential}
        close={done}
        initialError=""
        reauth={() => {
          rememberEditor("");
          login("");
        }}
        login={(key) => {
          rememberEditor(key);
          login(key);
        }}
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
        {credential && (
          <button
            className="studio-link"
            onClick={() => {
              rememberEditor("");
              login("");
              location.hash = "course";
            }}
          >
            Выйти
          </button>
        )}
      </header>
      <div className="manager-list">
        {!credential ? (
          <Access
            close={() => {
              location.hash = back;
            }}
            enter={(v) => {
              rememberEditor(v);
              login(v);
            }}
          />
        ) : !list ? (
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
            {error && (
              <p className="slide-error" role="alert">
                {error}
              </p>
            )}
            {local.damaged && (
              <p role="alert">Часть черновиков на устройстве недоступна.</p>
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
                      title="Удалить локальную копию"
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
              <section>
                <h2>На сервере</h2>
                {list.courses.map((c) => (
                  <button
                    key={c.id}
                    className="studio-item"
                    onClick={() =>
                      edit(c.damaged ? clone(newCourse(c)) : newCourse(c))
                    }
                  >
                    <b>{c.title}</b>
                    <span>
                      {c.damaged
                        ? "Открыть копию v" + c.revision
                        : c.published
                          ? "Опубликована v" + c.published
                          : "Черновик"}{" "}
                      · {c.items.length} мат.
                    </span>
                  </button>
                ))}
              </section>
            ) : (
              <p className="subtle">Соберите курс из презентаций и тестов.</p>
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
  credential,
  resources,
  close,
  initialError,
  reauth,
  login,
}: {
  first: CourseDraft;
  firstDirty: boolean;
  credential: string;
  resources: Resource[];
  close: () => void;
  initialError: string;
  reauth: () => void;
  login: (key: string) => void;
}) {
  const [draft, set] = useState(first);
  const [dirty, mark] = useState(firstDirty);
  const [busy, wait] = useState(false);
  const [message, tell] = useState("");
  const [error, warn] = useState(initialError);
  const [disk, failed] = useState(volatileCourse(first));
  const [history, browse] = useState(false);
  const [conflict, block] = useState(false);
  const [search, query] = useState("");
  const [kind, pick] = useState("");
  const lock = useRef(false);
  const builder = useRef<HTMLDivElement>(null);
  const lookup = new Map(resources.map((r) => [itemKey(r), r]));
  const included = new Set(draft.items.map(itemKey));
  const match = matchTerms(search);
  const matches = resources.filter(
    (r) => (!kind || r.kind === kind) && match(r.title + " " + r.description),
  );
  const publicUrl = "#course/" + draft.id;
  const missing = draft.items.some((it) => !lookup.get(itemKey(it))?.available);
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
  function toggle(resource: Resource) {
    const key = itemKey(resource);
    if (included.has(key))
      change({ items: draft.items.filter((i) => itemKey(i) !== key) });
    else
      change({
        items: [...draft.items, { id: resource.id, kind: resource.kind }],
      });
  }
  async function push(mode: SaveMode, copy = false) {
    if (lock.current || !credential) return;
    if (
      mode === "unpublish" &&
      !confirm(
        "Снять курс с публикации? Отдельные презентации останутся доступны.",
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
          credential,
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
        const current = await slidesAPI<Course>(path, credential).catch(
          () => undefined,
        );
        if (current?.mutation !== mutation) throw e;
        result = current;
      }
      if (result.mutation !== mutation || result.revision !== sent.revision + 1)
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
        if (e.status === 401) reauth();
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
            : message ||
              (dirty
                ? disk
                  ? "Не сохранено"
                  : "На устройстве"
                : draft.revision
                  ? "На сервере · v" + draft.revision
                  : "Новый курс")}
        </span>
        {draft.revision > 0 && (
          <button
            className="studio-link"
            disabled={busy || !credential}
            onClick={() => browse(true)}
          >
            <Icon name="history" />
            Версии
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
      </header>
      {!credential && <Access close={leave} enter={login} />}
      {history && (
        <ProgramHistory
          credential={credential}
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
        {disk && (
          <p className="slide-error" role="alert">
            Черновик курса не записан на устройстве. Сохраните его на сервере.
          </p>
        )}
        {error && (
          <p className="slide-error" role="alert">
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
              target="_blank"
              rel="noreferrer"
              href={publicUrl}
            >
              Открыть курс · v{draft.published} ↗
            </a>
            <CopyLink
              address={sharedLink(publicUrl)}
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
          <section>
            <h2>Программа · {draft.items.length}</h2>
            {!draft.items.length && (
              <p className="empty-course">
                Выберите презентации и тесты в библиотеке.
              </p>
            )}
            {missing && (
              <p className="slide-error">
                В программе есть черновики. Опубликуйте их или уберите из курса.
              </p>
            )}
            <ol className="course-sequence">
              {draft.items.map((it, i) => {
                const r = lookup.get(itemKey(it));
                return (
                  <li key={itemKey(it)}>
                    <span>{i + 1}</span>
                    <div>
                      <b>{r?.title || "Материал недоступен"}</b>
                      <small>{r?.description}</small>
                    </div>
                    <button
                      className="studio-icon-btn"
                      disabled={busy || !i}
                      aria-label={"Поднять материал " + (i + 1)}
                      onClick={() =>
                        change({ items: arrangeCourse(draft.items, i, i - 1) })
                      }
                    >
                      <Icon name="up" />
                    </button>
                    <button
                      className="studio-icon-btn"
                      disabled={busy || i === draft.items.length - 1}
                      aria-label={"Опустить материал " + (i + 1)}
                      onClick={() =>
                        change({ items: arrangeCourse(draft.items, i, i + 1) })
                      }
                    >
                      <Icon name="down" />
                    </button>
                    <button
                      className="studio-icon-btn"
                      disabled={busy}
                      aria-label={"Убрать материал " + (i + 1)}
                      onClick={() =>
                        change({ items: draft.items.filter((_, k) => k !== i) })
                      }
                    >
                      <Icon name="close" />
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
          <section>
            <h2>Библиотека</h2>
            <input
              type="search"
              className="studio-input"
              aria-label="Поиск материалов"
              placeholder="Поиск по названию"
              value={search}
              onChange={(e) => query(e.target.value)}
            />
            <div className="model-filters">
              {[
                ["", "Все"],
                ["deck", "Мои"],
                ["lecture", "Лекции"],
                ["practice", "Тесты"],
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
  credential,
  lookup,
  canRestore,
  canCopy,
  restore,
  close,
}: {
  draft: CourseDraft;
  credential: string;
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
    slidesAPI<Course[]>("editor-courses/" + draft.id + "/history", credential)
      .then((data) => {
        if (live) set(data);
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [draft.id, credential]);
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
