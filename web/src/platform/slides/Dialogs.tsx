import { InlineMath } from "../MarkdownWithMath";
import { useState, useEffect, useRef } from "react";
import { Canvas } from "./Canvas";
import { matchTerms } from "../course";
import { experiments } from "../models";
import { Curve, Icon, Modal, Thumb, templateName } from "./Visuals";
import {
  blankSlide,
  importDecks,
  newDraft,
  maxBackupBytes,
  type Meta,
  type Version,
  type Draft,
  type Slide,
  type Deck,
} from "./deck";
import {
  slidesAPI,
  localList,
  persist,
  getDraft,
  removeLocalDraft,
} from "./storage";

type Close = { close: () => void };
export function Library({
  choose,
  close,
  placement,
}: Close & {
  choose: (id: string, separate: boolean) => void;
  placement?: { hasModel: boolean; full: boolean };
}) {
  const [separate, onNewSlide] = useState(false);
  const [query, search] = useState("");
  const [category, group] = useState("");
  const match = matchTerms(query);
  const list = experiments.filter(
    (e) =>
      (!category || category === e.category) &&
      match(e.title + " " + e.description + " " + e.category),
  );
  return (
    <Modal title="Выберите опыт" close={close} wide>
      {placement && (
        <div
          className="model-placement"
          role="group"
          aria-label="Куда добавить опыт"
        >
          <button
            className="studio-btn"
            aria-pressed={!separate}
            onClick={() => onNewSlide(false)}
          >
            {placement.hasModel ? "Заменить на слайде" : "На этот слайд"}
          </button>
          <button
            className="studio-btn"
            aria-pressed={separate}
            disabled={placement.full}
            onClick={() => onNewSlide(true)}
          >
            На новый слайд
          </button>
        </div>
      )}
      <input
        type="search"
        autoFocus
        aria-label="Поиск опыта"
        placeholder="Поиск по названию или теме"
        className="studio-input"
        value={query}
        onChange={(event) => search(event.target.value)}
      />
      <div className="model-filters">
        {["", ...new Set(experiments.map((e) => e.category))].map((c) => (
          <button
            key={c}
            className="studio-btn"
            aria-pressed={category === c}
            onClick={() => group(c)}
          >
            {c || "Все"}
          </button>
        ))}
      </div>
      <div className="model-library">
        {list.map((e) => (
          <button
            className="model-card"
            key={e.id}
            onClick={() => choose(e.id, separate)}
          >
            <Curve model={e} />
            <b>{e.title}</b>
            <span>{e.category}</span>
          </button>
        ))}
      </div>
      {!list.length && <p role="status">Опыты не найдены</p>}
    </Modal>
  );
}

export function Templates({
  select,
  close,
}: Close & { select: (kind: Slide["kind"]) => void }) {
  return (
    <Modal title="Новый слайд" close={close}>
      <div className="template-picker">
        {(Object.keys(templateName) as Slide["kind"][]).map((k) => (
          <button key={k} onClick={() => select(k)}>
            <Thumb slide={{ ...blankSlide(k), title: "" }} />
            <span>{k === "question" ? "Вопрос с QR" : templateName[k]}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function Stamp({
  title,
  time,
  meta,
}: {
  title: string;
  time: number;
  meta: string;
}) {
  return (
    <span className="studio-stamp">
      <b>{title || "Без названия"}</b>
      <span>
        {meta}
        {time > 0 &&
          " · " +
            new Date(time).toLocaleString("ru-RU", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
      </span>
    </span>
  );
}

export function Collections({
  currentId,
  credential,
  close,
  open,
  remote,
  example,
  create,
  exportDeck,
  connect,
  logout,
}: Close & {
  currentId: string;
  credential: string;
  open: (d: Draft) => void;
  remote: (m: Meta) => Promise<void>;
  example: () => void;
  create: (type: "lecture" | "test") => void;
  exportDeck: () => void;
  connect: () => void;
  logout: () => void;
}) {
  const [data, reload] = useState(localList);
  const [deleting, confirmDelete] = useState<Draft>();
  const [message, setMessage] = useState("");
  const [menu, setMenu] = useState<Meta[]>();
  const [query, search] = useState("");
  const match = matchTerms(query);
  const matches = (title: string) => match(title || "Без названия");
  const local = data.drafts.filter((d) => matches(d.deck.title));
  const server = menu?.filter((m) => matches(m.title));
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  function choose(id: string) {
    try {
      const current = getDraft(id);
      if (current) {
        open(current);
        return;
      }
      setMessage("Черновик удалён с устройства.");
    } catch {
      setMessage("Не удалось прочитать черновик. Проверьте копию на сервере.");
    }
  }
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!credential) return;
    let live = true;
    slidesAPI<Meta[]>("editor", credential)
      .then((list) => {
        if (live) setMenu(list);
      })
      .catch((e) => {
        if (live) setMessage(e.message);
      });
    return () => {
      live = false;
    };
  }, [credential]);
  const [legacy] = useState(() => {
    try {
      return sessionStorage.getItem("wave2d.teacher.draft.v1");
    } catch {
      return null;
    }
  });
  async function upload(f: File | string) {
    try {
      if (typeof f !== "string" && f.size > maxBackupBytes)
        throw new Error("Файл больше 6 МиБ.");
      const drafts = importDecks(
        typeof f === "string" ? f : await f.text(),
      ).map(newDraft);
      if (!live.current) return;
      for (const draft of drafts.slice(1)) persist(draft);
      open(drafts[0]);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  return (
    <Modal title="Мои материалы" close={close} wide>
      <div className="studio-doc-tools">
        <button
          className="studio-btn primary"
          onClick={() => create("lecture")}
        >
          <Icon name="plus" />
          Новая лекция
        </button>
        <button className="studio-btn" onClick={() => create("test")}>
          <Icon name="plus" />
          Новый тест
        </button>
        <a className="studio-btn" href="#manage">
          <Icon name="folder" />
          Мои курсы
        </a>
        <button className="studio-btn" onClick={() => file.current?.click()}>
          <Icon name="folder" />
          Открыть файл
        </button>
        <input
          hidden
          ref={file}
          type="file"
          accept=".json,application/json"
          onChange={(event) => {
            const f = event.target.files?.[0];
            if (f) void upload(f);
            event.target.value = "";
          }}
        />
        <button className="studio-btn" onClick={exportDeck}>
          <Icon name="download" />
          Скачать копию
        </button>
        <button className="studio-link" onClick={example}>
          Открыть пример
        </button>
        {legacy && (
          <button className="studio-link" onClick={() => void upload(legacy)}>
            Импортировать старый черновик
          </button>
        )}
      </div>
      <input
        type="search"
        aria-label="Поиск материалов"
        placeholder="Поиск по названию"
        className="studio-input lecture-search"
        value={query}
        onChange={(event) => search(event.target.value)}
      />
      {(message || data.warning) && (
        <p role="alert">{message || data.warning}</p>
      )}
      {deleting && (
        <Modal
          title="Удалить копию с устройства?"
          close={() => confirmDelete(undefined)}
        >
          <p>«{deleting.deck.title || "Без названия"}»</p>
          {deleting.dirty && <p>Несохранённые правки будут потеряны.</p>}
          {!!deleting.revision && <p>Версии на сервере сохранятся.</p>}
          <div className="studio-doc-tools">
            <button
              className="studio-btn"
              onClick={() => confirmDelete(undefined)}
            >
              Отмена
            </button>
            <button
              className="studio-btn revision-remove"
              onClick={() => {
                try {
                  removeLocalDraft(deleting);
                  setMessage("");
                } catch (e) {
                  setMessage((e as Error).message);
                }
                reload(localList());
                confirmDelete(undefined);
              }}
            >
              Удалить с устройства
            </button>
          </div>
        </Modal>
      )}
      <div className="studio-lists">
        <section>
          <h3>На устройстве</h3>
          {local.map((d) => (
            <div className="saved-draft" key={d.localId}>
              <button className="studio-item" onClick={() => choose(d.localId)}>
                <Thumb slide={d.deck.slides[0]} />
                <Stamp
                  title={d.deck.title}
                  time={d.updated}
                  meta={
                    (d.deck.kind === "test" ? "Тест · " : "Лекция · ") +
                    (d.dirty ? "Черновик" : "Версия " + d.revision)
                  }
                />
              </button>
              {currentId !== d.localId && !d.pending && (
                <button
                  type="button"
                  className="studio-icon-btn"
                  aria-label={
                    "Удалить локальную копию «" +
                    (d.deck.title || "Без названия") +
                    "»"
                  }
                  title="Удалить локальную копию"
                  onClick={() => confirmDelete(d)}
                >
                  <Icon name="trash" />
                </button>
              )}
            </div>
          ))}
          {!local.length && (
            <p>{query ? "Ничего не найдено" : "Черновиков пока нет"}</p>
          )}
        </section>
        <section>
          <div className="studio-list-header">
            <h3>На сервере</h3>
            {credential && (
              <button className="studio-link" onClick={logout}>
                Выйти с сервера
              </button>
            )}
          </div>
          {!credential ? (
            <button className="studio-btn" onClick={connect}>
              <Icon name="lock" />
              Войти с ключом
            </button>
          ) : (
            <>
              {server?.map((v) => (
                <button
                  key={v.id}
                  className="studio-item"
                  disabled={v.damaged && !v.revision}
                  onClick={() =>
                    void remote(v).catch((e) => setMessage(e.message))
                  }
                >
                  <Icon name="folder" />
                  <Stamp
                    title={v.title}
                    time={v.updated}
                    meta={
                      v.damaged
                        ? v.revision
                          ? "Ошибка чтения · Открыть копию версии " + v.revision
                          : "Нет читаемых версий. Нужна резервная копия."
                        : (v.kind === "test" ? "Тест · " : "Лекция · ") +
                          "Версия " +
                          v.revision +
                          (v.published
                            ? " · Опубликована " + v.published
                            : " · Черновик")
                    }
                  />
                </button>
              ))}
              {!server && !message && <p role="status">Загрузка…</p>}
              {server && !server.length && (
                <p>{query ? "Ничего не найдено" : "Материалов пока нет"}</p>
              )}
            </>
          )}
        </section>
      </div>
    </Modal>
  );
}

export function RevisionDelete({
  path,
  credential,
  head,
  revision,
  removed,
}: {
  path: string;
  credential: string;
  head: { revision: number; published: number };
  revision: number;
  removed: () => void;
}) {
  const [confirm, ask] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  if (revision === head.revision || revision === head.published) return null;
  const close = () => {
    if (!busy) {
      ask(false);
      warn("");
    }
  };
  async function remove() {
    if (busy) return;
    wait(true);
    warn("");
    try {
      await slidesAPI(
        path + "/" + revision,
        credential,
        { base: head.revision },
        "DELETE",
      );
      removed();
    } catch (e) {
      // If the server removed the file and only the reply was lost, verify
      // absence rather than sending another destructive request.
      try {
        const history = await slidesAPI<{ revision: number }[]>(
          path + "/history",
          credential,
        );
        if (!history.some((v) => v.revision === revision)) {
          removed();
          return;
        }
      } catch {
        /* Keep the original error and the preview. */
      }
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button className="studio-btn revision-remove" onClick={() => ask(true)}>
        <Icon name="trash" />
        Удалить версию
      </button>
      {confirm && (
        <Modal title={"Удалить версию " + revision + "?"} close={close}>
          <p>Восстановить её из истории уже не получится.</p>
          {error && <p role="alert">{error}</p>}
          <div className="studio-doc-tools">
            <button className="studio-btn" disabled={busy} onClick={close}>
              Отмена
            </button>
            <button
              className="studio-btn revision-remove"
              disabled={busy}
              onClick={() => void remove()}
            >
              {busy ? "Удаление…" : "Удалить навсегда"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function History({
  id,
  credential,
  restore,
  copy,
  close,
  initial = 0,
}: Close & {
  id: string;
  initial?: number;
  credential: string;
  restore: (n: number) => Promise<void>;
  copy: (deck: Deck) => void;
}) {
  const [items, set] = useState<Meta[]>();
  const [error, warn] = useState("");
  const [revision, pick] = useState<number>();
  const [version, view] = useState<Version>();
  const [index, show] = useState(initial);
  const [busy, wait] = useState(false);
  useEffect(() => {
    let live = true;
    slidesAPI<Meta[]>("editor/" + id + "/history", credential)
      .then((list) => {
        if (live) {
          set(list);
          pick(list[0]?.revision);
          if (!list.length) warn("Сохранённых версий нет.");
        }
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, credential]);
  useEffect(() => {
    if (!revision) return;
    let live = true;
    view(undefined);
    warn("");
    slidesAPI<Version>("editor/" + id + "/" + revision, credential)
      .then((v) => {
        if (live) {
          view(v);
          show((old) => Math.min(old, v.deck.slides.length - 1));
        }
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, credential, revision]);
  const active = version?.revision === revision ? version : undefined;
  const slide = active?.deck.slides[index];
  return (
    <Modal
      title="История версий"
      close={() => {
        if (!busy) close();
      }}
      wide
    >
      <div className="version-browser">
        <div className="version-list">
          {items?.map((v) => (
            <button
              key={v.revision}
              className="studio-item"
              disabled={busy}
              aria-pressed={revision === v.revision}
              onClick={() => pick(v.revision)}
            >
              <Stamp
                title={
                  "Версия " +
                  v.revision +
                  (v.revision === items[0].published ? " · опубликована" : "")
                }
                time={v.updated}
                meta={v.title}
              />
            </button>
          ))}
        </div>
        <div className="version-inspect">
          {error ? (
            <p role="alert">{error}</p>
          ) : active && slide ? (
            <>
              <div className="studio-doc-tools">
                <button
                  className="studio-icon-btn"
                  aria-label="Предыдущий слайд"
                  onClick={() => show(index - 1)}
                  disabled={!index}
                >
                  <Icon name="previous" />
                </button>
                <select
                  className="version-slide"
                  aria-label="Слайд версии"
                  value={index}
                  onChange={(event) => show(Number(event.target.value))}
                >
                  {active.deck.slides.map((s, i) => (
                    <option key={s.id} value={i}>
                      {i + 1}. {s.title || templateName[s.kind]}
                    </option>
                  ))}
                </select>
                <button
                  className="studio-icon-btn"
                  aria-label="Следующий слайд"
                  onClick={() => show(index + 1)}
                  disabled={index === active.deck.slides.length - 1}
                >
                  <Icon name="next" />
                </button>
              </div>
              <div className="version-preview" key={revision + "." + index}>
                <Canvas slide={slide} />
                {slide.kind === "question" && slide.correct !== undefined && (
                  <p>
                    Верный ответ —{" "}
                    <InlineMath text={slide.options?.[slide.correct]} />.{" "}
                    <InlineMath text={slide.explanation} />
                  </p>
                )}
              </div>
              <div className="studio-doc-tools">
                <button
                  className="studio-btn"
                  disabled={busy}
                  onClick={() => {
                    wait(true);
                    void restore(active.revision)
                      .catch((e) => warn(e.message))
                      .finally(() => wait(false));
                  }}
                >
                  Восстановить
                </button>
                <button
                  className="studio-btn primary"
                  disabled={busy}
                  onClick={() =>
                    copy({
                      ...active.deck,
                      title: (
                        active.deck.title +
                        " · v" +
                        active.revision
                      ).slice(0, 160),
                    })
                  }
                >
                  Открыть копию
                </button>
                {items?.[0] && (
                  <RevisionDelete
                    key={active.revision}
                    path={"editor/" + id}
                    credential={credential}
                    head={items[0]}
                    revision={active.revision}
                    removed={() => {
                      const next = items.filter(
                        (v) => v.revision !== active.revision,
                      );
                      set(next);
                      pick(next[0]?.revision);
                    }}
                  />
                )}
              </div>
            </>
          ) : (
            <p role="status">Загрузка версии…</p>
          )}
        </div>
      </div>
    </Modal>
  );
}
export function Access({
  close,
  enter,
}: Close & { enter: (key: string) => void }) {
  const [value, setValue] = useState("");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const connect = async () => {
    wait(true);
    warn("");
    const key = value.trim();
    try {
      await slidesAPI<Meta[]>("editor", key);
      if (active.current) enter(key);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  };
  return (
    <Modal title="Вход для преподавателя" close={close}>
      <form
        className="access-form"
        onSubmit={(e) => {
          e.preventDefault();
          void connect();
        }}
      >
        <label>
          Ключ преподавателя
          <input
            className="studio-input"
            type="password"
            autoComplete="off"
            autoFocus
            required
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <details>
          <summary>Где взять ключ?</summary>
          <p>
            Ключ выдаёт администратор сайта. При первом запуске сервера он
            сохраняется в файле <code>/lectures/editor.key</code> контейнера
            classroom.
          </p>
        </details>
        {error && <p role="alert">{error}</p>}
        <button className="studio-btn primary" disabled={!value.trim() || busy}>
          Продолжить
        </button>
      </form>
    </Modal>
  );
}
