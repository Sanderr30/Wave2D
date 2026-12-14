import { useState, useRef, useEffect } from "react";
import { download } from "../storage";
import { uniqueId } from "../id";
import {
  type Slide,
  type Deck,
  type Draft,
  type SaveMode,
  blankSlide,
  exampleDeck,
  maxSlides,
  newDraft,
  problem,
  publicLink,
  replaceExperiment,
} from "./deck";
import { slidesAPI } from "./storage";
import { useDraft } from "./useDraft";
import { Canvas } from "./Canvas";
import {
  Access,
  Collections,
  FileDeck,
  History,
  Library,
  Templates,
} from "./Dialogs";
import { Show, roomKey, type LaunchPoll } from "./Show";
import { Icon, Thumb, Modal, templateName } from "./Visuals";
import "./studio.css";

type Dialog =
  | "gallery"
  | "new"
  | "history"
  | "collection"
  | "templates"
  | "replace"
  | "login"
  | "share"
  | "remove"
  | null;
type AfterLogin = SaveMode | "collection" | "history";
export function Editor() {
  const d = useDraft();
  const { draft, index, key, saving } = d;
  const { deck } = draft;
  const slide = deck.slides[index];
  const [dialog, open] = useState<Dialog>(null);
  const [show, present] = useState(false);
  const [form, setForm] = useState("");
  const [pending, after] = useState<AfterLogin>("collection");
  const [note, tell] = useState("");
  const [copied, mark] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef(-1);
  const close = () => {
    d.cancelRead();
    open(null);
  };
  const last = deck.slides.length - 1,
    full = last + 1 >= maxSlides;
  const blocked = saving || d.conflict;
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => tell(""), 3000);
    return () => clearTimeout(timer);
  }, [note]);
  useEffect(() => {
    tell("");
  }, [draft.mutation]);
  useEffect(() => {
    strip.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (stage.current) stage.current.scrollTop = 0;
  }, [slide.id, show]);
  function changeSlide(patch: Partial<Slide>) {
    const field = Object.keys(patch)[0];
    const option = patch.options?.findIndex(
      (label, i) => label !== slide.options?.[i],
    );
    const group =
      patch.options?.length !== slide.options?.length && patch.options
        ? ""
        : [
              "text",
              "formula",
              "title",
              "explanation",
              "parameters",
              "options",
            ].includes(field)
          ? slide.id + field + (option ?? "")
          : "";
    d.change(
      {
        ...deck,
        slides: deck.slides.map((s) =>
          s.id === slide.id ? { ...s, ...patch } : s,
        ),
      },
      index,
      group,
    );
  }
  function insert(s: Slide) {
    if (full) return;
    const list = deck.slides.slice();
    list.splice(index + 1, 0, s);
    d.change({ ...deck, slides: list }, index + 1);
    close();
  }
  function add(kind: Slide["kind"]) {
    if (kind === "experiment") open("gallery");
    else insert(blankSlide(kind));
  }
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || from > last || to > last || from === to) return;
    const list = deck.slides.slice();
    list.splice(to, 0, list.splice(from, 1)[0]);
    d.change({ ...deck, slides: list }, to);
  }
  function load(next: Draft) {
    if (d.open(next)) {
      close();
      setForm("");
      tell("");
    }
  }
  function exportDeck() {
    download(
      (deck.title || "Лекция").replace(/[\\/:*?"<>|]/g, "-") + ".json",
      JSON.stringify({ version: 1, deck }, null, 2),
      "application/json",
    );
  }
  function login(mode: AfterLogin) {
    after(mode);
    open("login");
  }
  async function save(mode: SaveMode = "draft", credential = key) {
    if (mode === "publish") {
      const bad = problem(deck);
      if (bad) {
        d.select(bad.index);
        d.warn(bad.message);
        close();
        return;
      }
    }
    if (!credential) {
      login(mode);
      return;
    }
    const version = await d.push(mode, credential);
    if (!version) {
      close();
      return;
    }
    if (mode === "publish") {
      mark(false);
      open("share");
    } else {
      close();
      tell(
        mode === "draft"
          ? version.dirty
            ? ""
            : "Сохранено на сервере"
          : "Публикация снята",
      );
    }
  }
  const launch: LaunchPoll = async (options) => {
    if (!key)
      throw new Error(
        "Сохраните лекцию на сервере и войдите с ключом преподавателя.",
      );
    const version = await d.push();
    if (!version || version.dirty)
      throw new Error("Вернитесь в редактор и проверьте сохранение.");
    const result = await slidesAPI<{ code: string; teacherToken: string }>(
      "editor/" + draft.id + "/rooms",
      key,
      { ...options, revision: version.revision },
    );
    return { ...result, storageKey: roomKey(version.id, version.revision) };
  };
  function preview() {
    const issue = problem(deck);
    if (issue) {
      d.select(issue.index);
      d.warn(issue.message);
      return;
    }
    d.warn("");
    present(true);
  }
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (show || dialog) return;
      const cmd = e.metaKey || e.ctrlKey,
        field = (e.target as Element)?.closest("input,textarea,select");
      if (cmd && e.code === "KeyS") {
        e.preventDefault();
        if (!blocked) void save();
        return;
      }
      if (field) return;
      if (cmd && e.code === "KeyZ") {
        e.preventDefault();
        d.undo(!e.shiftKey);
      }
      if (cmd && e.code === "KeyD" && !full) {
        e.preventDefault();
        insert({ ...slide, id: uniqueId() });
      }
      if (!cmd && e.key === "ArrowUp") {
        e.preventDefault();
        d.select(Math.max(0, index - 1));
      }
      if (!cmd && e.key === "ArrowDown") {
        e.preventDefault();
        d.select(Math.min(last, index + 1));
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });
  if (show)
    return (
      <Show
        deck={deck}
        initial={index}
        source={draft}
        close={() => present(false)}
        launch={launch}
        connect={!key ? d.login : undefined}
      />
    );
  const message = d.issue || note;
  const link = publicLink(draft.id);
  const status = saving
    ? "Сохранение…"
    : d.conflict
      ? "Конфликт версий"
      : d.storageError && draft.dirty
        ? "Не сохранено"
        : draft.pending
          ? "Нет подтверждения"
          : draft.dirty
            ? "На устройстве"
            : draft.revision
              ? "На сервере · v" + draft.revision
              : "Пример";
  return (
    <div className="studio">
      <header className="studio-bar">
        <a
          className="studio-brand"
          href="#course"
          title="К курсу"
          aria-label="К курсу"
          onClick={(e) => {
            if (
              d.storageError &&
              draft.dirty &&
              !confirm("Изменения не сохранены. Выйти?")
            )
              e.preventDefault();
          }}
        >
          <Icon name="back" />
          <b>Wave2D</b>
        </a>
        <button
          className="studio-btn"
          onClick={() => open("collection")}
          disabled={saving}
        >
          <Icon name="folder" />
          Лекции
        </button>
        <button
          className="studio-icon-btn new-deck"
          onClick={() => open("new")}
          disabled={saving}
          title="Новая лекция"
          aria-label="Новая лекция"
        >
          <Icon name="plus" />
          <span>Новая лекция</span>
        </button>
        <input
          className="studio-name"
          maxLength={160}
          aria-label="Название лекции"
          title="Название лекции"
          placeholder="Название лекции"
          value={deck.title}
          onChange={(event) =>
            d.change(
              { ...deck, title: event.target.value },
              index,
              "deck-title",
            )
          }
        />
        <span className="studio-state" role="status">
          {draft.revision > 0 && !draft.dirty && <Icon name="cloud" />}
          {status}
        </span>
        <div className="studio-primary">
          <button
            className="studio-btn"
            disabled={blocked}
            onClick={() => void save()}
          >
            <Icon name="save" />
            Сохранить
          </button>
          <button
            className="studio-btn"
            disabled={blocked}
            onClick={() => {
              mark(false);
              open("share");
            }}
          >
            <Icon name="share" />
            Публикация
          </button>
          <button className="studio-btn primary" onClick={preview}>
            <Icon name="play" />
            Показ
          </button>
        </div>
      </header>
      {(message || d.storageError || d.conflict) && (
        <div
          className="studio-notice"
          role={d.issue || d.storageError ? "alert" : "status"}
        >
          <span>
            {d.storageError
              ? "Черновик не записан на устройстве. Скачайте копию."
              : message}
          </span>
          {d.conflict && (
            <>
              <button className="studio-btn" onClick={() => d.localCopy()}>
                Сохранить копию
              </button>
              <button
                className="studio-btn"
                onClick={() =>
                  void d.fetchVersion(draft).catch((e) => d.setIssue(e.message))
                }
              >
                Открыть с сервера
              </button>
            </>
          )}
          {(d.issue || d.storageError) && (
            <button className="studio-link" onClick={exportDeck}>
              Скачать копию
            </button>
          )}
          {d.issue && !d.conflict && (
            <button
              className="studio-icon-btn"
              aria-label="Закрыть сообщение"
              onClick={() => {
                d.setIssue("");
                d.warn("");
              }}
            >
              <Icon name="close" />
            </button>
          )}
        </div>
      )}
      <div className="studio-work">
        <aside className="slide-rail" aria-label="Слайды">
          <button
            className="studio-btn add-slide"
            disabled={full}
            onClick={() => open("templates")}
          >
            <Icon name="plus" />
            Слайд
          </button>
          <div className="slide-strip" ref={strip}>
            {deck.slides.map((entry, i) => (
              <button
                key={entry.id}
                className="slide-mini"
                aria-current={index === i ? "true" : undefined}
                aria-label={
                  "Слайд " +
                  (i + 1) +
                  ". " +
                  (entry.title || templateName[entry.kind])
                }
                onClick={() => d.select(i)}
                draggable
                onDragStart={(e) => {
                  drag.current = i;
                  e.dataTransfer.setData("text/plain", entry.id);
                }}
                onDragEnd={() => {
                  drag.current = -1;
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  move(drag.current, i);
                  drag.current = -1;
                }}
              >
                <span>{i + 1}</span>
                <Thumb slide={entry} />
              </button>
            ))}
          </div>
        </aside>
        <div className="studio-body">
          <div className="studio-tools">
            <div className="studio-insert">
              <button
                className="studio-btn"
                disabled={full}
                onClick={() => add("text")}
              >
                <Icon name="text" />
                Текст
              </button>
              <button
                className="studio-btn"
                aria-pressed={!!slide.formula || form === slide.id}
                onClick={() => {
                  setForm(slide.id);
                  requestAnimationFrame(() => {
                    const el = stage.current?.querySelector<HTMLInputElement>(
                      ".equation-input input",
                    );
                    el?.focus();
                    el?.scrollIntoView({ block: "nearest" });
                  });
                }}
              >
                <Icon name="formula" />
                Формула
              </button>
              <button
                className="studio-btn"
                disabled={full}
                onClick={() => add("experiment")}
              >
                <Icon name="experiment" />
                Опыт
              </button>
              <button
                className="studio-btn"
                disabled={full}
                onClick={() => add("question")}
              >
                <Icon name="question" />
                Вопрос
              </button>
            </div>
            <div className="studio-tool-group">
              <button
                className="studio-icon-btn"
                title="Отменить"
                aria-label="Отменить"
                disabled={!d.canUndo}
                onClick={() => d.undo()}
              >
                <Icon name="undo" />
              </button>
              <button
                className="studio-icon-btn"
                title="Повторить"
                aria-label="Повторить"
                disabled={!d.canRedo}
                onClick={() => d.undo(false)}
              >
                <Icon name="redo" />
              </button>
              <button
                className="studio-btn"
                title="История версий"
                disabled={!draft.revision || blocked}
                onClick={() => (key ? open("history") : login("history"))}
              >
                <Icon name="history" />
                Версии
              </button>
            </div>
          </div>
          <div className="studio-stage" ref={stage}>
            <Canvas
              key={slide.id}
              slide={slide}
              change={changeSlide}
              choose={() => open("replace")}
              showFormula={form === slide.id}
            />
          </div>
          <div className="studio-bottom">
            <span>
              {index + 1} / {deck.slides.length}
            </span>
            <div className="studio-tool-group">
              <button
                className="studio-icon-btn"
                title="Выше"
                aria-label="Переместить выше"
                disabled={index === 0}
                onClick={() => move(index, index - 1)}
              >
                <Icon name="up" />
              </button>
              <button
                className="studio-icon-btn"
                title="Ниже"
                aria-label="Переместить ниже"
                disabled={index === last}
                onClick={() => move(index, index + 1)}
              >
                <Icon name="down" />
              </button>
              <button
                className="studio-btn"
                disabled={full}
                onClick={() => insert({ ...slide, id: uniqueId() })}
              >
                <Icon name="copy" />
                Дублировать
              </button>
              <button
                className="studio-icon-btn"
                title="Удалить слайд"
                aria-label="Удалить слайд"
                disabled={!last}
                onClick={() => open("remove")}
              >
                <Icon name="trash" />
              </button>
            </div>
            <button className="studio-link export-slide" onClick={exportDeck}>
              <Icon name="download" />
              Скачать копию
            </button>
          </div>
        </div>
      </div>
      {dialog === "templates" && <Templates close={close} select={add} />}
      {(dialog === "gallery" || dialog === "replace") && (
        <Library
          close={close}
          choose={(id) => {
            if (dialog === "gallery") insert(blankSlide("experiment", id));
            else {
              const patch = replaceExperiment(slide, id);
              if (patch) changeSlide(patch);
              close();
            }
          }}
        />
      )}
      {dialog === "new" && (
        <FileDeck close={close} create={(deck: Deck) => load(newDraft(deck))} />
      )}
      {dialog === "collection" && (
        <Collections
          close={close}
          credential={key}
          open={load}
          remote={async (m) => {
            if (await d.fetchVersion(m)) close();
          }}
          example={() => load(newDraft(exampleDeck()))}
          create={() => open("new")}
          exportDeck={exportDeck}
          connect={() => login("collection")}
          logout={() => {
            d.login("");
            close();
          }}
        />
      )}
      {dialog === "login" && (
        <Access
          close={close}
          enter={(value) => {
            d.login(value);
            if (pending === "collection" || pending === "history") {
              open(pending);
              return;
            }
            close();
            void save(pending, value);
          }}
        />
      )}
      {dialog === "remove" && (
        <Modal title={"Удалить слайд " + (index + 1) + "?"} close={close}>
          <div className="studio-doc-tools">
            <button className="studio-btn" onClick={close}>
              Отмена
            </button>
            <button
              className="studio-btn danger"
              onClick={() => {
                d.change(
                  {
                    ...deck,
                    slides: deck.slides.filter((_, i) => i !== index),
                  },
                  Math.min(last - 1, index),
                );
                close();
              }}
            >
              Удалить
            </button>
          </div>
        </Modal>
      )}
      {dialog === "history" && (
        <History
          close={close}
          id={draft.id}
          credential={key}
          restore={async (n) => {
            if (
              !confirm(
                "Вернуть версию " +
                  n +
                  " в редактор? " +
                  (draft.dirty || draft.pending
                    ? "Сначала сохраним текущие правки на сервере."
                    : "Текущая версия останется в истории."),
              )
            )
              return;
            await d.fetchVersion(draft, n);
            open((dialog) => (dialog === "history" ? null : dialog));
          }}
        />
      )}
      {dialog === "share" && (
        <Modal title="Публикация" close={close}>
          <div className="studio-share">
            {draft.published > 0 ? (
              <>
                <p>Студентам доступна версия {draft.published}.</p>
                <a href={link} target="_blank" rel="noreferrer">
                  {link}
                </a>
                <div className="studio-doc-tools">
                  <button
                    className="studio-btn"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(link);
                        mark(true);
                      } catch {
                        tell("Скопируйте ссылку вручную.");
                      }
                    }}
                  >
                    {copied ? "Скопировано" : "Скопировать ссылку"}
                  </button>
                  <button
                    className="studio-link"
                    disabled={blocked}
                    onClick={() => void save("unpublish")}
                  >
                    Снять с публикации
                  </button>
                </div>
              </>
            ) : (
              <p>
                Лекция появится в программе курса. Вопросы станут доступны для
                самопроверки.
              </p>
            )}
            {(!draft.published ||
              draft.published !== draft.revision ||
              draft.dirty) && (
              <button
                className="studio-btn primary"
                disabled={blocked}
                onClick={() => void save("publish")}
              >
                {draft.published ? "Опубликовать изменения" : "Опубликовать"}
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
