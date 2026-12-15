import { CreateMaterial, type MaterialKind } from "./CreateMaterial";
import { AccountButton } from "../HostTools";
import { useState, useRef, useEffect } from "react";
import { download } from "../storage";
import { CopyLink, sharedLink } from "../CopyLink";
import { uniqueId } from "../id";
import {
  type Slide,
  type DeckIssue,
  type Draft,
  type SaveMode,
  blankSlide,
  exampleDeck,
  maxSlides,
  newDraft,
  problem,
  replaceExperiment,
  validId,
} from "./deck";
import { slidesAPI, SlideError } from "./storage";
import { useDraft } from "./useDraft";
import { templates } from "./templates";
import { Workspace } from "./Workspace";
import { SlideMenu } from "./SlideMenu";
import { Canvas } from "./Canvas";
import { Access, Collections, History, Library, Templates } from "./Dialogs";
import {
  Show,
  PollButtons,
  type PollMode,
  ProjectionFallback,
  roomKey,
  savedRoom,
  resumeProjection,
  type LaunchPoll,
} from "./Show";
import { Icon, Thumb, Modal, templateName } from "./Visuals";
import "./studio.css";
import "./workspace.css";

type Dialog =
  | "gallery"
  | "attach"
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
export function Editor({ query = "" }: { query?: string }) {
  const d = useDraft();
  const { draft, index, key, saving } = d;
  const { deck } = draft;
  const slide = deck.slides[index];
  const [creation, setCreation] = useState<{
    type: MaterialKind;
    course?: string;
  }>({ type: "lecture" });
  const titleLabel =
    deck.kind === "test" ? "Название теста" : "Название лекции";
  function create(type: MaterialKind, course?: string) {
    setCreation({ type, course });
    open("new");
  }

  const [dialog, open] = useState<Dialog>(null);
  const [resume, clearResume] = useState(() => resumeProjection(query));
  // Check only on reload. A different draft must not silently replace the projected deck.
  const [missingProjection] = useState(
    () =>
      !!resume &&
      (draft.id !== resume.id ||
        draft.revision !== resume.revision ||
        (!!resume.room && savedRoom(draft) !== resume.room) ||
        !deck.slides.some((s) => s.id === resume.slideId)),
  );
  const [show, present] = useState(!!resume);
  const [initialPoll, startPoll] = useState<PollMode>(
    resume?.room ? "resume" : null,
  );
  const [form, setForm] = useState("");
  const [pending, after] = useState<AfterLogin>("collection");
  const [notice, setNotice] = useState<{ text: string; mutation: string }>();
  const note = notice?.mutation === draft.mutation ? notice?.text : undefined;
  const tell = (text: string) =>
    setNotice(text ? { text, mutation: draft.mutation } : undefined);
  const strip = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const newQuestion = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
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
    const rail = strip.current;
    if (!rail) return;
    const reveal = () =>
      rail
        .querySelector('[aria-current="true"]')
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [slide.id, index, show]);
  function changeSlide(patch: Partial<Slide>) {
    const field = Object.keys(patch)[0];
    const option = patch.options?.findIndex(
      (label, i) => label !== slide.options?.[i],
    );
    const changedExtra =
      field === "extras" && patch.extras?.length === slide.extras?.length
        ? patch.extras?.find(
            (entry, i) => entry.value !== slide.extras?.[i].value,
          )
        : undefined;
    const group = changedExtra
      ? slide.id + "extra-" + changedExtra.id
      : patch.options?.length !== slide.options?.length && patch.options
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
  function focusBlock(id: string, part?: DeckIssue["part"]) {
    requestAnimationFrame(() => {
      const block = stage.current?.querySelector<HTMLElement>(
        '[data-block="' + id + '"]',
      );
      const el =
        id === "new-question"
          ? newQuestion.current
          : id === "deck"
            ? nameInput.current
            : typeof part === "number"
              ? block?.querySelectorAll<HTMLTextAreaElement>(
                  ".slide-choice textarea",
                )[part]
              : block?.querySelector<HTMLElement>(
                  part === "correct"
                    ? 'input[type="radio"]'
                    : part === "explanation"
                      ? ".slide-feedback"
                      : 'textarea,input,.slide-description[role="button"]',
                );
      if (!el) return;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      // Rich text is a rendered preview until the author starts editing.
      if (el.matches('.slide-description[role="button"]')) el.click();
    });
  }
  function validForShow() {
    const issue = problem(deck);
    if (!issue) return true;
    if (issue.block !== "deck") d.select(issue.index);
    d.warn(issue.message);
    close();
    focusBlock(issue.block, issue.part);
    return false;
  }
  function addBlock(kind: "text" | "formula") {
    if (kind === "text" && (slide.noText || !slide.text)) {
      changeSlide({ text: "", noText: undefined });
      focusBlock("text");
      return;
    }
    if (kind === "formula" && !slide.formula) {
      setForm(slide.id);
      focusBlock("formula");
      return;
    }
    const extras = slide.extras ?? [];
    if (extras.length >= 10) {
      tell("На слайде уже десять дополнительных блоков.");
      return;
    }
    const id = uniqueId();
    changeSlide({ extras: [...extras, { id, kind, value: "" }] });
    focusBlock("extra-" + id);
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
  useEffect(() => {
    if (!query || saving || show || location.hash !== "#author?" + query)
      return;
    const params = new URLSearchParams(query);
    if (params.has("projector")) return;
    // Consume this request once. Let the router see the clean hash so a
    // second template link in the same editor works, even for the same deck.
    location.replace("#author");
    const template = templates.find((t) => t.id === params.get("template"));
    if (template) load(newDraft(template.create()));
    else if (params.has("new")) {
      const id = params.get("course");
      create(
        params.get("new") === "test" ? "test" : "lecture",
        id && validId.test(id) ? id : undefined,
      );
    } else if (params.has("template")) tell("Шаблон не найден");
  }, [query, saving, show]);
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
    if (mode === "publish" && !validForShow()) return;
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
    type Created = { code: string; teacherToken: string };
    const storageKey = roomKey(draft);
    // Link a known revision to its public practice lock, but never save a
    // dirty draft or require editor credentials just to show a vote.
    if (key && draft.revision && !draft.dirty) {
      try {
        const created = await slidesAPI<Created>(
          "editor/" + draft.id + "/rooms",
          key,
          { ...options, revision: draft.revision },
        );
        return { ...created, storageKey };
      } catch (error) {
        if (
          !(error instanceof SlideError) ||
          ![401, 404, 409].includes(error.status)
        )
          throw error;
      }
    }
    const result = await slidesAPI<Created>("rooms", "", {
      ...options,
      title: deck.title,
      slides: deck.slides.filter((slide) => slide.kind === "question"),
    });
    return { ...result, storageKey };
  };
  function preview(qr: PollMode = null) {
    if (!validForShow()) return;
    d.prepareProjection();
    d.warn("");
    startPoll(qr);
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
  function exitProjection() {
    clearResume(undefined);
    present(false);
  }
  const returning = resume
    ? deck.slides.findIndex((s) => s.id === resume.slideId)
    : index;
  if (resume && missingProjection) {
    return <ProjectionFallback code={resume.room} close={exitProjection} />;
  }
  if (show)
    return (
      <Show
        deck={deck}
        initial={returning}
        resumedRoom={resume?.room}
        initialPoll={initialPoll}
        onPosition={d.select}
        source={draft}
        close={exitProjection}
        launch={launch}
      />
    );
  const problemText = d.issue || d.validation;
  const message = problemText || note;
  const link = sharedLink("deck/" + draft.id);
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
          Материалы
        </button>
        <div className="new-actions">
          <button
            type="button"
            className="studio-link"
            disabled={saving}
            aria-label="Новая лекция"
            onClick={() => create("lecture")}
          >
            <Icon name="plus" />
            Лекция
          </button>
          <button
            type="button"
            className="studio-link"
            disabled={saving}
            aria-label="Новый тест"
            onClick={() => create("test")}
          >
            <Icon name="plus" />
            Тест
          </button>
        </div>
        <input
          ref={nameInput}
          className="studio-name"
          maxLength={160}
          aria-label={titleLabel}
          title={titleLabel}
          placeholder={titleLabel}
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
            onClick={() => open("share")}
          >
            <Icon name="share" />
            Публикация
          </button>
          <button className="studio-btn primary" onClick={() => preview()}>
            <Icon name="play" />
            Показ
          </button>
        </div>
        <AccountButton locked={saving || (d.storageError && draft.dirty)} />
      </header>
      {(message || d.storageError || d.conflict) && (
        <div
          className="studio-notice"
          role={problemText || d.storageError ? "alert" : "status"}
        >
          {d.storageError && (
            <span>Черновик не записан на устройстве. Скачайте копию.</span>
          )}
          {(problemText || !d.storageError) && <span>{message}</span>}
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
          {problemText && !d.conflict && (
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
              <div key={entry.id} className="slide-row">
                <button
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
                <SlideMenu
                  index={i}
                  active={i === index}
                  select={() => d.select(i)}
                >
                  <button
                    className="studio-btn"
                    disabled={full}
                    onClick={() => open("templates")}
                  >
                    <Icon name="plus" />
                    Вставить слайд
                  </button>
                  <button
                    className="studio-btn"
                    disabled={full}
                    onClick={() => insert({ ...entry, id: uniqueId() })}
                  >
                    <Icon name="copy" />
                    Дублировать
                  </button>
                  <button
                    className="studio-btn"
                    disabled={!i}
                    onClick={() => move(i, i - 1)}
                  >
                    <Icon name="up" />
                    Переместить выше
                  </button>
                  <button
                    className="studio-btn"
                    disabled={i === last}
                    onClick={() => move(i, i + 1)}
                  >
                    <Icon name="down" />
                    Переместить ниже
                  </button>
                  {entry.noTitle && (
                    <button
                      className="studio-btn"
                      onClick={() => {
                        changeSlide({ noTitle: undefined });
                        focusBlock("title");
                      }}
                    >
                      <Icon name="text" />
                      Вернуть заголовок
                    </button>
                  )}
                  {entry.kind === "cover" && (
                    <button
                      className="studio-btn"
                      onClick={() => changeSlide({ noArt: !slide.noArt })}
                    >
                      <Icon name="cover" />
                      {entry.noArt ? "Вернуть волны" : "Убрать волны"}
                    </button>
                  )}
                  {entry.kind === "text" && !entry.visual && entry.text && (
                    <button
                      className="studio-btn"
                      onClick={() => changeSlide({ reveal: !entry.reveal })}
                    >
                      <Icon name="play" />
                      {entry.reveal
                        ? "Основной текст сразу"
                        : "Основной текст по щелчку"}
                    </button>
                  )}
                  <button
                    className="studio-btn danger"
                    disabled={!last}
                    onClick={() => open("remove")}
                  >
                    <Icon name="trash" />
                    Удалить слайд
                  </button>
                </SlideMenu>
              </div>
            ))}
          </div>
        </aside>
        <div className="studio-body">
          <div className="studio-tools">
            <div className="studio-insert">
              <button
                className="studio-btn"
                onClick={() => addBlock("text")}
                title="Добавить текст на слайд"
              >
                <Icon name="text" />
                Текст
              </button>
              <button
                className="studio-btn"
                onClick={() => addBlock("formula")}
                title="Добавить формулу на слайд"
              >
                <Icon name="formula" />
                Формула
              </button>
              <button
                className="studio-btn"
                title="Добавить опыт на текущий или новый слайд"
                onClick={() => open("attach")}
              >
                <Icon name="experiment" />
                Опыт
              </button>
              <button
                className="studio-btn"
                ref={newQuestion}
                disabled={full}
                onClick={() => add("question")}
              >
                <Icon name="qr" />
                Вопрос с QR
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
                aria-label="Версии"
                disabled={!draft.revision || blocked}
                onClick={() => (key ? open("history") : login("history"))}
              >
                <Icon name="history" />
                Версии
              </button>
            </div>
          </div>
          {slide.kind === "question" && (
            <div className="question-actions">
              <label>
                <span>Ответы</span>
                <select
                  aria-label="Разбор самопроверки"
                  value={deck.feedback ?? "each"}
                  onChange={(e) =>
                    d.change(
                      {
                        ...deck,
                        feedback: e.target.value === "end" ? "end" : "each",
                      },
                      index,
                    )
                  }
                >
                  <option value="each">Разбор сразу</option>
                  <option value="end">Разбор в конце</option>
                </select>
              </label>
              <PollButtons disabled={blocked} open={preview} />
            </div>
          )}
          <Workspace
            stage={stage}
            slideId={slide.id}
            index={index}
            total={deck.slides.length}
            select={d.select}
            free={!!slide.layout}
            reset={() => changeSlide({ layout: undefined })}
          >
            <Canvas
              key={slide.id}
              slide={slide}
              change={changeSlide}
              choose={() => open("replace")}
              showFormula={form === slide.id}
              hideFormula={() => setForm("")}
            />
          </Workspace>
        </div>
      </div>
      {dialog === "templates" && <Templates close={close} select={add} />}
      {(dialog === "gallery" ||
        dialog === "replace" ||
        dialog === "attach") && (
        <Library
          close={close}
          placement={
            dialog === "attach"
              ? { hasModel: !!slide.experiment, full }
              : undefined
          }
          choose={(id, separate) => {
            if (dialog === "gallery" || separate)
              insert(blankSlide("experiment", id));
            else {
              const patch = replaceExperiment(slide, id);
              if (patch) changeSlide(patch);
              close();
              if (!slide.experiment)
                requestAnimationFrame(() =>
                  stage.current
                    ?.querySelector('[data-block="model"]')
                    ?.scrollIntoView({ block: "nearest" }),
                );
            }
          }}
        />
      )}
      {dialog === "new" && (
        <CreateMaterial
          key={creation.type + "/" + (creation.course ?? "")}
          close={close}
          initial={creation.type}
          courseId={creation.course}
          credential={key}
          login={d.login}
          create={(deck, courseId) => load({ ...newDraft(deck), courseId })}
        />
      )}
      {dialog === "collection" && (
        <Collections
          currentId={draft.localId}
          close={close}
          credential={key}
          open={load}
          remote={async (m) => {
            if (await d.fetchVersion(m)) close();
          }}
          example={() => load(newDraft(exampleDeck()))}
          create={create}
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
          initial={index}
          copy={(deck) => load(newDraft(deck))}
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
                  <CopyLink
                    address={link}
                    label="Адрес презентации"
                    className="studio-btn"
                  />
                  <a
                    className="studio-btn"
                    href={
                      "#manage?add=" +
                      draft.id +
                      (draft.courseId ? "&course=" + draft.courseId : "")
                    }
                  >
                    Добавить в курс
                  </a>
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
                {draft.courseId
                  ? "После публикации добавьте материал в выбранный курс."
                  : "По ссылке будет доступна текущая версия."}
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
