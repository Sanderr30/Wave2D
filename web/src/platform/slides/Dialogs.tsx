import type { useBackup } from "./useBackup";
import { importBackup } from "./backup";
import { AccountContext } from "../HostTools";
import { Feedback, notify } from "../Notices";
import { InlineMath } from "../MarkdownWithMath";
import { useState, useEffect, useRef, useContext } from "react";
import { Canvas } from "./Canvas";
import { matchTerms } from "../course";
import { slideExperiments } from "./slideExperiments";
import { ExperimentPreview, Icon, Modal, Thumb, templateName } from "./Visuals";
import {
  blankSlide,
  hasQuestion,
  newDraft,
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
  placement?: { full: boolean; slideFull: boolean };
}) {
  const [separate, onNewSlide] = useState(!!placement?.slideFull && !placement.full);
  const [query, search] = useState("");
  const [category, group] = useState("");
  const match = matchTerms(query);
  const list = slideExperiments.filter(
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
            disabled={placement.slideFull}
            onClick={() => onNewSlide(false)}
          >
            На этот слайд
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
        {["", ...new Set(slideExperiments.map((e) => e.category))].map((c) => (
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
            disabled={placement?.full && placement.slideFull}
            onClick={() => choose(e.id, separate)}
          >
            <ExperimentPreview id={e.id} />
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
  test,
  close,
}: Close & { test?: boolean; select: (kind: Slide["kind"] | "local") => void }) {
  return (
    <Modal title="Новый слайд" close={close}>
      <div className="template-picker">
        {(Object.keys(templateName) as Slide["kind"][]).map((k) => (
          <button key={k} onClick={() => select(k)}>
            <Thumb slide={{ ...blankSlide(k), title: "" }} />
            <span>
              {k === "question"
                ? test
                  ? "Вопрос"
                  : "Вопрос с QR"
                : templateName[k]}
            </span>
          </button>
        ))}
        {!test && (
          <button onClick={() => select("local")}>
            <Thumb slide={blankSlide("question")} />
            <span>Вопрос без QR</span>
          </button>
        )}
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
  close,
  open,
  pendingSave,
  remote,
  example,
  create,
  backup,
}: Close & {
  currentId: string;
  open: (d: Draft) => boolean;
  pendingSave: () => Promise<void> | null;
  remote: (m: Meta) => Promise<void>;
  example: () => void;
  create: (type: "lecture" | "test") => void;
  backup: ReturnType<typeof useBackup>;
}) {
  const { serverEnabled, legacyArchive } = useContext(AccountContext);
  const [data, reload] = useState(localList);
  const [deleting, confirmDelete] = useState<Draft>();
  const [message, setMessage] = useState("");
  const [menu, setMenu] = useState<Meta[]>();
  const [query, search] = useState("");
  const match = matchTerms(query);
  const matches = (title: string) => match(title || "Без названия");
  const local = data.drafts.filter((d) => matches(d.deck.title));
  const server = menu?.filter((m) => matches(m.title));
  const importingFile = useRef<AbortController | null>(null);
  useEffect(() => () => importingFile.current?.abort(), []);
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
    if (!serverEnabled) return;
    let live = true;
    slidesAPI<Meta[]>("editor")
      .then((list) => {
        if (live) setMenu(list);
      })
      .catch((e) => {
        if (live) setMessage(e.message);
      });
    return () => {
      live = false;
    };
  }, [serverEnabled]);
  const [legacy] = useState(() => {
    try {
      return sessionStorage.getItem("wave2d.teacher.draft.v1");
    } catch {
      return null;
    }
  });
  const [importing, progress] = useState("");
  async function upload(f: File | string) {
    if (importingFile.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    importingFile.current = controller;
    setMessage("");
    progress("Проверка файла…");
    try {
      let offline = false;
      const decks = await importBackup(f, !!serverEnabled, progress, {
        signal,
        offline: () => {
          offline = true;
        },
      });
      if (signal.aborted) return;
      // Autosave can begin while the file chooser or ZIP decoder is open.
      // Wait before writing any imported drafts, even for a legacy collection.
      const saving = pendingSave();
      if (saving) {
        progress("Сохраняем предыдущий материал…");
        await saving;
        if (signal.aborted) return;
      }
      const drafts = decks.map(newDraft);
      for (const draft of drafts.slice(1)) persist(draft);
      if (!open(drafts[0])) {
        setMessage("Импорт отменён. Текущий материал остался открыт.");
        return;
      }
      if (offline)
        notify(
          "Часть изображений сохранена только на устройстве. После подключения сохраните материал.",
          "info",
        );
    } catch (e) {
      if (!signal.aborted) setMessage((e as Error).message);
    } finally {
      importingFile.current = null;
      if (!signal.aborted) progress("");
    }
  }
  function dismiss() {
    importingFile.current?.abort();
    close();
  }
  return (
    <Modal title="Мои материалы" close={dismiss} wide>
      {importing && (
        <div className="studio-doc-tools">
          <span role="status">{importing}</span>
          <button className="studio-btn" onClick={dismiss}>
            Отменить импорт
          </button>
        </div>
      )}
      <div inert={!!importing} className="collection-body">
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
          <button
            className="studio-btn"
            onClick={() => file.current?.click()}
            title="Открыть файл JSON или ZIP"
          >
            <Icon name="folder" />
            Открыть файл
          </button>
          <input
            hidden
            ref={file}
            type="file"
            accept=".json,.zip,application/json,application/zip"
            onChange={(event) => {
              const f = event.target.files?.[0];
              if (f) void upload(f);
              event.target.value = "";
            }}
          />
          {backup.progress ? (
            <button
              type="button"
              className="studio-btn"
              onClick={backup.cancel}
              title="Отменить скачивание"
              aria-label="Отменить скачивание"
            >
              <Icon name="close" />
              <span role="status">{backup.progress}</span>
            </button>
          ) : (
            <button
              type="button"
              className="studio-btn"
              onClick={backup.exportDeck}
            >
              <Icon name="download" />
              Скачать копию
            </button>
          )}
          <button className="studio-link" onClick={example}>
            Открыть пример
          </button>
          {legacyArchive && (
            <button
              className="studio-link"
              onClick={() =>
                void slidesAPI("editor-legacy")
                  .then((data) => upload(JSON.stringify(data)))
                  .catch((e) => setMessage(e.message))
              }
            >
              Импортировать архив с сервера
            </button>
          )}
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
          <Feedback message={message || data.warning} />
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
                <button
                  className="studio-item"
                  onClick={() => choose(d.localId)}
                >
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
          {serverEnabled && (
            <section>
              <div className="studio-list-header">
                <h3>На сервере</h3>
              </div>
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
                          (v.published === v.revision
                            ? "Опубликовано"
                            : v.published
                              ? "Есть изменения"
                              : "Черновик")
                    }
                  />
                </button>
              ))}
              {!server && !message && <p role="status">Загрузка…</p>}
              {server && !server.length && (
                <p>{query ? "Ничего не найдено" : "Материалов пока нет"}</p>
              )}
            </section>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function RevisionDelete({
  path,
  head,
  revision,
  removed,
}: {
  path: string;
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
      await slidesAPI(path + "/" + revision, { base: head.revision }, "DELETE");
      removed();
    } catch (e) {
      // If the server removed the file and only the reply was lost, verify
      // absence rather than sending another destructive request.
      try {
        const history = await slidesAPI<{ revision: number }[]>(
          path + "/history",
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
          <Feedback message={error} />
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
  restore,
  copy,
  close,
  initial = 0,
}: Close & {
  id: string;
  initial?: number;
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
    slidesAPI<Meta[]>("editor/" + id + "/history")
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
  }, [id]);
  useEffect(() => {
    if (!revision) return;
    let live = true;
    view(undefined);
    warn("");
    slidesAPI<Version>("editor/" + id + "/" + revision)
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
  }, [id, revision]);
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
              data-revision={v.revision}
              onClick={() => pick(v.revision)}
            >
              <Stamp
                title={
                  v.revision === items[0].published
                    ? "Опубликовано"
                    : v.mode === "auto"
                      ? "Автосохранение"
                      : v.mode === "publish"
                        ? "Ранняя публикация"
                        : v.mode === "unpublish"
                          ? "Снято с публикации"
                          : "Сохранено"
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
                {hasQuestion(slide) && slide.correct !== undefined && (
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
