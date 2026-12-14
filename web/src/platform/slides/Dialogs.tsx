import { useState, useEffect, useRef } from "react";
import { experiments } from "../models";
import { Curve, Icon, Modal, Thumb, templateName } from "./Visuals";
import {
  blankSlide,
  importDecks,
  newDraft,
  maxBackupBytes,
  type Meta,
  type Draft,
  type Slide,
  type Deck,
} from "./deck";
import { slidesAPI, localList, persist, getDraft } from "./storage";

type Close = { close: () => void };
export function Library({
  choose,
  close,
}: Close & { choose: (id: string) => void }) {
  const [query, search] = useState("");
  const [category, group] = useState("");
  const list = experiments.filter(
    (e) =>
      (!category || category === e.category) &&
      (e.title + " " + e.description + " " + e.category)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <Modal title="Выберите опыт" close={close} wide>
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
            onClick={() => choose(e.id)}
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
            <span>{templateName[k]}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function Stamp({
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
  credential: string;
  open: (d: Draft) => void;
  remote: (m: Meta) => Promise<void>;
  example: () => void;
  create: () => void;
  exportDeck: () => void;
  connect: () => void;
  logout: () => void;
}) {
  const [data] = useState(localList);
  const [message, setMessage] = useState("");
  const [menu, setMenu] = useState<Meta[]>();
  const [query, search] = useState("");
  const matches = (title: string) =>
    (title || "Без названия")
      .toLowerCase()
      .includes(query.trim().toLowerCase());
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
    <Modal title="Мои лекции" close={close} wide>
      <div className="studio-doc-tools">
        <button className="studio-btn primary" onClick={create}>
          <Icon name="plus" />
          Новая лекция
        </button>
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
        aria-label="Поиск лекций"
        placeholder="Поиск по названию"
        className="studio-input lecture-search"
        value={query}
        onChange={(event) => search(event.target.value)}
      />
      {(message || data.warning) && (
        <p role="alert">{message || data.warning}</p>
      )}
      <div className="studio-lists">
        <section>
          <h3>На устройстве</h3>
          {local.map((d) => (
            <button
              className="studio-item"
              key={d.localId}
              onClick={() => choose(d.localId)}
            >
              <Thumb slide={d.deck.slides[0]} />
              <Stamp
                title={d.deck.title}
                time={d.updated}
                meta={d.dirty ? "Черновик" : "Версия " + d.revision}
              />
            </button>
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
                        : "Версия " +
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
                <p>{query ? "Ничего не найдено" : "Лекций пока нет"}</p>
              )}
            </>
          )}
        </section>
      </div>
    </Modal>
  );
}

export function History({
  id,
  credential,
  restore,
  close,
}: Close & {
  id: string;
  credential: string;
  restore: (n: number) => Promise<void>;
}) {
  const [items, set] = useState<Meta[]>();
  const [error, warn] = useState("");
  useEffect(() => {
    let live = true;
    slidesAPI<Meta[]>("editor/" + id + "/history", credential)
      .then((list) => {
        if (live) set(list);
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, credential]);
  return (
    <Modal title="История версий" close={close}>
      {error && <p role="alert">{error}</p>}
      {items?.map((v) => (
        <button
          key={v.revision}
          className="studio-item"
          onClick={() => void restore(v.revision).catch((e) => warn(e.message))}
        >
          <Stamp
            title={v.title}
            time={v.updated}
            meta={"Версия " + v.revision + " · Слайдов " + v.count}
          />
          <span>Восстановить</span>
        </button>
      ))}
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
        {error && <p role="alert">{error}</p>}
        <button className="studio-btn primary" disabled={!value.trim() || busy}>
          Продолжить
        </button>
      </form>
    </Modal>
  );
}
export function FileDeck({
  create,
  close,
}: Close & { create: (d: Deck) => void }) {
  const [title, rename] = useState("");
  return (
    <Modal title="Новая лекция" close={close}>
      <form
        className="access-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim())
            create({
              title: title.trim(),
              slides: [{ ...blankSlide("cover"), title: title.trim() }],
            });
        }}
      >
        <label>
          Название лекции
          <input
            autoFocus
            className="studio-input"
            required
            maxLength={160}
            value={title}
            onChange={(event) => rename(event.target.value)}
          />
        </label>
        <button className="studio-btn primary" disabled={!title.trim()}>
          Создать
        </button>
      </form>
    </Modal>
  );
}
