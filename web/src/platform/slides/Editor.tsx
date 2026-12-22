import { slideExperimentById } from "./slideExperiments";
import { usePublic } from "./publicData";
import { CreateMaterial, type MaterialKind } from "./CreateMaterial";
import { courseHref } from "./courses";
import { attachPublished } from "./quickCourse";
import { notify, useNotice, usePendingNotice } from "../Notices";
import { AccountButton } from "../HostTools";
import { useState, useRef, useEffect } from "react";
import { useBackup } from "./useBackup";
import { syncImages } from "./images";
import { ImageDialog } from "./ImageDialog";
import { Publication } from "./Publication";
import { uniqueId } from "../id";
import {
  type Slide,
  type Picture,
  type Extra,
  hasQuestion,
  isPoll,
  imageIDs,
  type DeckIssue,
  type Draft,
  type SaveMode,
  blankSlide,
  type Deck,
  readDeck,
  maxSlides,
  newDraft,
  problem,
  replaceExperiment,
  validId,
} from "./deck";
import { defaults } from "../models";
import { slidesAPI } from "./storage";
import { useDraft } from "./useDraft";
import { templates } from "./templates";
import { Workspace } from "./Workspace";
import { SlideMenu } from "./SlideMenu";
import { Canvas } from "./Canvas";
import { Collections, History, Library, Templates } from "./Dialogs";
import {
  Show,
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
  | "picture"
  | "gallery"
  | "attach"
  | "new"
  | "history"
  | "collection"
  | "templates"
  | "replace"
  | "feedback"
  | "share"
  | "remove"
  | null;
type EditorClipboard = { slide: Slide } | { block: Extra };
const textField = "input,textarea,select,[contenteditable=true]";

export function Editor({ query = "" }: { query?: string }) {
  const { data, error } = usePublic<Deck>("editor-example");
  if (!data && !error)
    return (
      <div className="studio-loading" role="status">
        Открываем редактор…
      </div>
    );
  const example = data
    ? readDeck(data)
    : { title: "", slides: [blankSlide("cover")] };
  return <EditorWorkspace example={example} query={query} />;
}
function EditorWorkspace({ query, example }: { query: string; example: Deck }) {
  const d = useDraft(example);
  const [adding, busyCourse] = useState(false);
  const [publishError, setPublishError] = useState("");
  useNotice(d.validation);
  const { draft, index, saving } = d;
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
  const [clipboard, setClipboard] = useState<EditorClipboard>();
  const [replacingModel, setReplacingModel] = useState("");
  const [picture, setPicture] = useState<{
    previous?: Picture;
    initial?: File;
  }>({});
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
  const tell = (text: string) => {
    if (text) notify(text);
  };
  const strip = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const newQuestion = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const drag = useRef(-1);
  const close = () => {
    d.cancelRead();
    setPicture({});
    open(null);
  };
  const last = deck.slides.length - 1,
    full = last + 1 >= maxSlides;
  const hasExperiment =
    !!slide.experiment || !!slide.extras?.some((e) => e.kind === "experiment");
  const blocked = saving || adding || d.conflict;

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
        ? patch.extras?.find((entry, i) => {
            const previous = slide.extras?.[i];
            if (entry.kind === "image") return false;
            if (entry.kind === "experiment")
              return previous?.kind === "experiment" &&
                entry.value === previous.value &&
                entry.parameters !== previous.parameters;
            return entry.value !== previous?.value;
          })
        : undefined;
    const group =
      changedExtra
        ? slide.id + "extra-" + changedExtra.id
        : patch.options?.length !== slide.options?.length && patch.options
          ? ""
          : [
                "text",
                "formula",
                "title",
                "question",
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
                      ? "textarea.slide-feedback"
                      : 'textarea,input,.slide-description[role="button"],.equation-preview,.image-edit',
                );
      if (!el) return;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      // Text and formula blocks are rendered between edits.
      if (el.matches('.slide-description[role="button"],.equation-preview'))
        el.click();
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
    appendBlock({ id: uniqueId(), kind, value: "" });
  }
  function pictureDialog(previous?: Picture, initial?: File) {
    if (!previous && (slide.extras?.length ?? 0) >= 10) {
      notify("На слайде уже десять дополнительных блоков.", "error");
      return;
    }
    setPicture({ previous, initial });
    open("picture");
  }
  function applyPicture(item: Picture) {
    const extras = slide.extras ?? [];
    const next = picture.previous
      ? extras.map((e) => (e.id === item.id ? item : e))
      : [...extras, item];
    changeSlide({ extras: next });
    close();
    focusBlock("extra-" + item.id);
  }
  function copySlide(source: Slide) {
    setClipboard({ slide: source });
    tell("Слайд скопирован");
  }
  function copyBlock(id: string): boolean {
    const extra = slide.extras?.find((e) => "extra-" + e.id === id);
    if (extra?.value) {
      setClipboard({ block: extra });
    } else if (id === "model" && slide.experiment) {
      setClipboard({
        block: {
          id,
          kind: "experiment",
          value: slide.experiment,
          parameters: slide.parameters,
        },
      });
    } else if (id === "title" || id === "text" || id === "formula") {
      const value = slide[id];
      if (!value) return false;
      setClipboard({
        block: { id, kind: id === "formula" ? "formula" : "text", value },
      });
    } else {
      return false;
    }
    tell("Блок скопирован");
    return true;
  }
  function pasteSelection() {
    if (!clipboard) return;
    if ("slide" in clipboard) {
      if (full) {
        tell("В материале уже 60 слайдов.");
        return;
      }
      const copy = { ...clipboard.slide, id: uniqueId() };
      if (deck.kind === "test") delete copy.localCheck;
      insert(copy);
      return;
    }
    const block = clipboard.block;
    if (block.kind === "text" && !slide.text) {
      changeSlide({ text: block.value, noText: undefined });
      focusBlock("text");
    } else if (block.kind === "text" && block.value.length > 2000) {
      tell("Для вставки длинного текста выберите слайд со свободным основным текстом.");
    } else {
      appendBlock({ ...block, id: uniqueId() });
    }
  }
  function appendBlock(block: Extra) {
    const extras = slide.extras ?? [];
    if (extras.length >= 10) {
      tell("На слайде уже десять дополнительных блоков.");
      return;
    }
    changeSlide({ extras: [...extras, block] });
    if (block.kind === "experiment") {
      requestAnimationFrame(() =>
        stage.current
          ?.querySelector('[data-block="extra-' + block.id + '"]')
          ?.scrollIntoView({ block: "nearest" }),
      );
    } else {
      focusBlock("extra-" + block.id);
    }
  }
  useEffect(() => {
    if (show || dialog) return;
    const copy = (event: ClipboardEvent) => {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        target.closest(textField) ||
        window.getSelection()?.toString()
      )
        return;
      const block = target.closest<HTMLElement>("[data-block]")?.dataset.block;
      if (block) {
        if (!copyBlock(block)) return;
      } else {
        copySlide(slide);
      }
      event.clipboardData?.setData("application/x-wave2d-editor", "1");
      event.preventDefault();
    };
    const paste = (event: ClipboardEvent) => {
      const files = event.clipboardData?.files;
      if (files?.length) {
        event.preventDefault();
        if (files.length === 1) pictureDialog(undefined, files[0]);
        else notify("Вставляйте по одному изображению.", "error");
      } else if (
        clipboard &&
        !(event.target instanceof Element && event.target.closest(textField))
      ) {
        event.preventDefault();
        pasteSelection();
      }
    };
    window.addEventListener("copy", copy);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("copy", copy);
      window.removeEventListener("paste", paste);
    };
  });
  function insert(s: Slide) {
    if (full) return;
    const list = deck.slides.slice();
    list.splice(index + 1, 0, s);
    d.change({ ...deck, slides: list }, index + 1);
    close();
  }
  function add(kind: Slide["kind"] | "local") {
    if (kind === "experiment") open("gallery");
    else if (kind === "local") insert({ ...blankSlide("question"), localCheck: true });
    else insert(blankSlide(kind));
  }
  function addQuestion(local = false) {
    if (deck.kind === "test") {
      add("question");
      return;
    }
    if (!hasQuestion(slide))
      changeSlide({ question: "", options: ["", ""], localCheck: local || undefined });
    else if (!!slide.localCheck !== local)
      changeSlide({ localCheck: local || undefined });
    focusBlock(slide.kind === "question" ? "title" : "question");
  }
  function addExperiment(id: string) {
    const model = slideExperimentById(id)!;
    if (hasExperiment) {
      appendBlock({
        id: uniqueId(),
        kind: "experiment",
        value: id,
        parameters: defaults(model),
      });
    } else {
      changeSlide({ experiment: id, parameters: defaults(model) });
      requestAnimationFrame(() =>
        stage.current
          ?.querySelector('[data-block="model"]')
          ?.scrollIntoView({ block: "nearest" }),
      );
    }
  }
  function changeExperiment(id: string) {
    if (replacingModel === "model") {
      const patch = replaceExperiment(slide, id);
      if (patch) changeSlide(patch);
      return;
    }
    const current = slide.extras?.find((e) => "extra-" + e.id === replacingModel);
    if (current?.kind !== "experiment" || current.value === id) return;
    const model = slideExperimentById(id)!;
    changeSlide({
      extras: slide.extras?.map((e) =>
        e.id === current.id
          ? { ...current, value: id, parameters: defaults(model) }
          : e,
      ),
    });
  }
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || from > last || to > last || from === to) return;
    const list = deck.slides.slice();
    list.splice(to, 0, list.splice(from, 1)[0]);
    d.change({ ...deck, slides: list }, to);
  }
  function load(next: Draft) {
    if (!d.open(next)) return false;
    close();
    setForm("");
    return true;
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
    const courseParam = params.get("course");
    const courseId =
      courseParam && validId.test(courseParam) ? courseParam : undefined;
    const edit = params.get("edit");
    if (edit && validId.test(edit)) {
      void d
        .fetchVersion({ id: edit, revision: 0 }, undefined, courseId)
        .catch((e) => d.setIssue(e.message));
      return;
    }
    const templateDraft = (deck: Draft["deck"]) =>
      load({ ...newDraft(deck), courseId });
    if (template) {
      const content = template.create();
      if (content instanceof Promise)
        void content.then(templateDraft).catch((e) => d.setIssue(e.message));
      else templateDraft(content);
    } else if (params.has("new")) {
      const id = params.get("course");
      create(
        params.get("new") === "test" ? "test" : "lecture",
        id && validId.test(id) ? id : undefined,
      );
    } else if (params.has("template")) tell("Шаблон не найден");
  }, [query, saving, show]);
  const backup = useBackup(deck, dialog === "collection");
  const { exportDeck } = backup;
  usePendingNotice(
    (saving || adding) && !show && !d.storageError && dialog !== "collection",
    "Сервер долго отвечает",
    "Скачать копию",
    exportDeck,
  );
  async function save(mode: SaveMode = "draft") {
    if (mode === "publish" && !validForShow()) return;
    const version = await d.push(mode);
    if (!version) {
      close();
      return;
    }
    if (mode === "publish") {
      open("share");
      setPublishError("");
      if (version.courseId) {
        busyCourse(true);
        try {
          tell(await attachPublished(version.courseId, version.id));
        } catch (e) {
          const message = "Материал сохранён. " + (e as Error).message;
          notify(message, "error");
          setPublishError(message);
        } finally {
          busyCourse(false);
        }
      } else tell("Материал опубликован");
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
    // A retry after an autosave must use the same route and immutable
    // question set as the first attempt, even if the draft got a revision.
    const questions = deck.slides.filter(isPoll);
    await syncImages({ ...deck, slides: questions });
    const result = await slidesAPI<Created>("rooms", {
      ...options,
      title: deck.title,
      slides: questions,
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
        target = e.target as Element;
      if (cmd && e.code === "KeyS") {
        e.preventDefault();
        if (!blocked) void save();
        return;
      }
      if (target?.closest(textField)) return;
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
        editorPreview
        close={exitProjection}
        launch={deck.kind === "test" ? undefined : launch}
      />
    );
  const problemText = d.issue || d.validation;
  const message = problemText;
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
              ? draft.published === draft.revision
                ? "Опубликовано"
                : draft.auto
                  ? "Автосохранено"
                  : "Черновик сохранён"
              : "Пример";
  return (
    <div
      className="studio"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        if (dialog) return;
        if (e.dataTransfer.files.length !== 1) {
          notify("Вставляйте по одному изображению.", "error");
          return;
        }
        pictureDialog(undefined, e.dataTransfer.files[0]);
      }}
    >
      <header className="studio-bar">
        <a
          className="studio-brand"
          href={draft.courseId ? courseHref(draft.courseId) : "#course"}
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
        <span
          className="studio-state"
          role="status"
          data-revision={draft.revision}
        >
          {draft.revision > 0 && !draft.dirty && <Icon name="cloud" />}
          {status}
        </span>
        <div className="studio-primary">
          <button
            className="studio-btn"
            disabled={
              blocked ||
              (!!draft.revision &&
                !draft.auto &&
                !draft.pending &&
                !draft.dirty)
            }
            title="Сохранить версию черновика"
            onClick={() => void save()}
          >
            <Icon name="save" />
            Сохранить
          </button>
          <button
            className="studio-btn"
            disabled={blocked}
            onClick={() => {
              setPublishError("");
              open("share");
            }}
          >
            <Icon name="share" />
            {draft.published ? "Публикация" : "Опубликовать"}
          </button>
          <button className="studio-btn primary" onClick={() => preview()}>
            <Icon name="play" />
            Показ
          </button>
        </div>
        <AccountButton locked={saving || (d.storageError && draft.dirty)} />
      </header>
      {(d.issue || d.storageError || d.conflict) && (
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
                    (entry.title || entry.question || templateName[entry.kind])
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
                    aria-keyshortcuts="Control+C Meta+C"
                    onClick={() => copySlide(entry)}
                  >
                    <Icon name="copy" />
                    Копировать слайд
                  </button>
                  {clipboard && "slide" in clipboard && (
                    <button
                      className="studio-btn"
                      disabled={full}
                      aria-keyshortcuts="Control+V Meta+V"
                      onClick={pasteSelection}
                    >
                      <Icon name="paste" />
                      Вставить скопированный слайд
                    </button>
                  )}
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
                type="button"
                className="studio-btn insert-image"
                title="Добавить изображение или GIF"
                onClick={() => pictureDialog()}
              >
                <Icon name="image" />
                Картинка
              </button>
              <button
                className="studio-btn"
                ref={newQuestion}
                disabled={deck.kind === "test" && full}
                aria-pressed={deck.kind === "test" ? undefined : isPoll(slide)}
                onClick={() => addQuestion()}
              >
                <Icon name={deck.kind === "test" ? "plus" : "qr"} />
                {deck.kind === "test" ? "Вопрос" : "Вопрос с QR"}
              </button>
              {deck.kind !== "test" && (
                <button
                  className="studio-btn"
                  aria-pressed={!!slide.localCheck}
                  title="Проверка прямо на слайде. По ссылке студент получает вопрос и разбор."
                  onClick={() => addQuestion(true)}
                >
                  <Icon name="question" />
                  Вопрос без QR
                </button>
              )}
              {clipboard && "block" in clipboard && (
                <button
                  className="studio-btn"
                  aria-keyshortcuts="Control+V Meta+V"
                  onClick={pasteSelection}
                >
                  <Icon name="paste" />
                  Вставить блок
                </button>
              )}
            </div>
            <div className="studio-tool-group">
              {deck.kind === "test" && (
                <button
                  className="studio-btn feedback-setting"
                  title="Когда показывать разбор"
                  aria-label={
                    deck.feedback === "each" ? "Разбор сразу" : "Разбор в конце"
                  }
                  onClick={() => open("feedback")}
                >
                  <Icon name="check" />
                  <span>
                    {deck.feedback === "each"
                      ? "Разбор сразу"
                      : "Разбор в конце"}
                  </span>
                </button>
              )}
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
                onClick={() => open("history")}
              >
                <Icon name="history" />
                Версии
              </button>
            </div>
          </div>
          <Workspace
            stage={stage}
            slideId={slide.id}
            index={index}
            total={deck.slides.length}
            select={d.select}
            free={!!slide.layout}
            allowOverlap={!!slide.allowOverlap}
            toggleOverlap={() => changeSlide({ allowOverlap: !slide.allowOverlap || undefined })}
            reset={() => changeSlide({ layout: undefined, allowOverlap: undefined })}
          >
            <Canvas
              key={slide.id}
              slide={slide}
              change={changeSlide}
              choose={(block) => {
                setReplacingModel(block);
                open("replace");
              }}
              editImage={(item) => pictureDialog(item)}
              copyBlock={copyBlock}
              showFormula={form === slide.id}
              hideFormula={() => setForm("")}
            />
          </Workspace>
        </div>
      </div>
      {dialog === "picture" && (
        <ImageDialog
          previous={picture.previous}
          retained={imageIDs({
            ...deck,
            slides: deck.slides.map((s) =>
              s.id === slide.id
                ? {
                    ...s,
                    extras: s.extras?.filter(
                      (e) => e.id !== picture.previous?.id,
                    ),
                  }
                : s,
            ),
          })}
          initial={picture.initial}
          close={close}
          accept={applyPicture}
        />
      )}
      {dialog === "templates" && (
        <Templates close={close} select={add} test={deck.kind === "test"} />
      )}
      {(dialog === "gallery" ||
        dialog === "replace" ||
        dialog === "attach") && (
        <Library
          close={close}
          placement={
            dialog === "attach"
              ? { slideFull: hasExperiment && (slide.extras?.length ?? 0) >= 10, full }
              : undefined
          }
          choose={(id, separate) => {
            if (dialog === "gallery" || separate)
              insert(blankSlide("experiment", id));
            else {
              close();
              if (dialog === "replace") changeExperiment(id);
              else addExperiment(id);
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
          create={(deck, courseId) => load({ ...newDraft(deck), courseId })}
        />
      )}
      {dialog === "collection" && (
        <Collections
          currentId={draft.localId}
          close={close}
          open={load}
          pendingSave={d.pendingSave}
          remote={async (m) => {
            if (await d.fetchVersion(m)) close();
          }}
          example={() => load(newDraft(example))}
          create={create}
          backup={backup}
        />
      )}
      {dialog === "feedback" && (
        <Modal title="Когда показывать разбор" close={close}>
          <div className="feedback-settings">
            {(["each", "end"] as const).map((mode) => (
              <button
                className="studio-btn"
                key={mode}
                aria-pressed={(deck.feedback ?? "end") === mode}
                onClick={() => {
                  d.change({ ...deck, feedback: mode }, index);
                  close();
                }}
              >
                <Icon name="check" />
                {mode === "each"
                  ? "После каждого ответа"
                  : "После завершения теста"}
              </button>
            ))}
          </div>
        </Modal>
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
        <Publication
          draft={draft}
          busy={adding || saving}
          blocked={blocked}
          unsafe={!!d.storageError && draft.dirty}
          attachFailed={!!publishError}
          close={close}
          save={(mode) => void save(mode)}
        />
      )}
    </div>
  );
}
