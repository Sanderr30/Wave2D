import { slideExperimentById } from "./slideExperiments";
import {
  defaults,
  sanitizeParameters,
  type Parameters,
} from "../models";
import { parseLessons, type TeacherLesson } from "../teacherLessons";
import { uniqueId } from "../id";
import { validFormula } from "../MathBlock";
import { validInlineMath, validMarkdownMath } from "../MarkdownWithMath";
export { validFormula };

import { visuals } from "./templates";
export type BlockBox = { x: number; y: number; w: number; h?: number };
export type Layout = Record<string, BlockBox>;
export type Picture = {
  id: string;
  kind: "image";
  value: string;
  alt?: string;
};
export type ExtraExperiment = {
  id: string;
  kind: "experiment";
  value: string;
  parameters?: Parameters;
};
export type Extra =
  | { id: string; kind: "text" | "formula"; value: string }
  | Picture
  | ExtraExperiment;
export const mediaId = /^[0-9a-f]{64}$/;
export function imageIDs(deck: Deck) {
  return [
    ...new Set(
      deck.slides.flatMap((s) =>
        (s.extras ?? []).filter((e) => e.kind === "image").map((e) => e.value),
      ),
    ),
  ];
}
export type Slide = {
  noTitle?: boolean;
  noText?: boolean;
  noArt?: boolean;
  visual?: string;
  reveal?: boolean;
  localCheck?: boolean;
  allowOverlap?: boolean;
  extras?: Extra[];
  layout?: Layout;
  id: string;
  kind: "cover" | "text" | "question" | "experiment";
  title: string;
  text?: string;
  formula?: string;
  experiment?: string;
  parameters?: Parameters;
  question?: string;
  options?: string[];
  correct?: number;
  explanation?: string;
};
export function questionPrompt(slide: Slide) {
  return slide.kind === "question" ? slide.title : slide.question;
}
export function isPoll(slide: Slide) {
  return hasQuestion(slide) && !slide.localCheck;
}
export function hasQuestion(slide: Slide) {
  return questionPrompt(slide) !== undefined;
}
export type Deck = {
  kind?: "lecture" | "test";
  feedback?: "each" | "end";
  title: string;
  slides: Slide[];
};
export type Meta = {
  courseId?: string;
  mode?: SaveMode;
  kind?: Deck["kind"];
  id: string;
  title: string;
  revision: number;
  published: number;
  updated: number;
  count: number;
  questions: number;
  damaged?: boolean;
};
export type Version = Meta & {
  deck: Deck;
  mutation?: string;
  unchanged?: boolean;
};
export type Draft = {
  auto?: boolean;
  courseId?: string;
  localId: string;
  id: string;
  deck: Deck;
  revision: number;
  published: number;
  mutation: string;
  dirty: boolean;
  updated: number;
  pending?: { mutation: string; localMutation: string; mode: SaveMode };
};
export type SaveMode = "auto" | "draft" | "publish" | "unpublish";
export const maxSlides = 60;
export const maxBytes = 512 * 1024;
// A recoverable local export may exceed the server's request limit.
export const maxBackupBytes = 6 * 1024 * 1024;
export const validId = /^[a-z0-9][a-z0-9-]{0,63}$/;
export function blankSlide(
  kind: Slide["kind"],
  experiment = "oscillator",
): Slide {
  const id = uniqueId();
  if (kind === "experiment") {
    const model = slideExperimentById(experiment)!;
    return {
      id,
      kind,
      experiment,
      title: model.title,
      parameters: defaults(model),
    };
  }
  if (kind === "question") return { id, kind, title: "", options: ["", ""] };
  return { id, kind, title: "" };
}
export function replaceExperiment(
  slide: Slide,
  experiment: string,
): Partial<Slide> | undefined {
  if (slide.experiment === experiment) return;
  const model = slideExperimentById(experiment)!;
  const title =
    slide.kind === "experiment" &&
    slide.title === slideExperimentById(slide.experiment ?? "")?.title
      ? model.title
      : slide.title;
  return { experiment, parameters: defaults(model), title };
}
export function newDraft(deck: Deck): Draft {
  return {
    localId: uniqueId(),
    id: uniqueId(),
    deck,
    revision: 0,
    published: 0,
    mutation: uniqueId(),
    dirty: true,
    updated: Date.now(),
  };
}
export function asDraft(v: Version): Draft {
  return {
    ...newDraft(v.deck),
    id: v.id,
    courseId: v.courseId,
    revision: v.revision,
    auto: v.mode === "auto",
    published: v.published,
    dirty: false,
    updated: v.updated,
  };
}
function fromLesson(l: TeacherLesson): Deck {
  const slides: Slide[] = [];
  if (l.text) {
    for (let i = 0; i < l.text.length; i += 8000)
      slides.push({
        ...blankSlide("text"),
        title: l.title,
        text: l.text.slice(i, i + 8000),
      });
  }
  if (l.experiment) slides.push(blankSlide("experiment", l.experiment));
  for (const q of l.questions)
    slides.push({
      ...blankSlide("question"),
      title: q.prompt,
      options: q.options,
      correct: q.correct,
      explanation: q.explanation,
    });
  return { title: l.title, slides };
}
function string(v: unknown, limit: number) {
  if (typeof v !== "string" || v.length > limit)
    throw new Error("Проверьте текст и длину полей.");
  return v;
}
// Rebuild all imported data. Never take a server identity or access key from a file.
export function readDeck(input: unknown): Deck {
  const data = input as Deck;
  if (
    !data ||
    !Array.isArray(data.slides) ||
    !data.slides.length ||
    data.slides.length > maxSlides
  )
    throw new Error("В лекции должно быть от 1 до 60 слайдов.");
  const seen = new Set<string>();
  const slides = data.slides.map((raw, i): Slide => {
    const error = new Error("Проверьте слайд " + (i + 1) + ".");
    if (
      !raw ||
      typeof raw.id !== "string" ||
      !validId.test(raw.id) ||
      seen.has(raw.id) ||
      !["cover", "text", "experiment", "question"].includes(raw.kind)
    )
      throw error;
    seen.add(raw.id);
    const p: Slide = {
      id: raw.id,
      kind: raw.kind,
      title: string(raw.title, raw.kind === "question" ? 1000 : 300),
    };
    if (raw.text !== undefined) p.text = string(raw.text, 8000);
    if (raw.formula !== undefined) p.formula = string(raw.formula, 1000);
    if (raw.question !== undefined) {
      if (p.kind === "question") throw error;
      p.question = string(raw.question, 1000);
    }
    if (hasQuestion(p)) {
      if (
        !Array.isArray(raw.options) ||
        raw.options.length < 2 ||
        raw.options.length > 6
      )
        throw error;
      p.options = raw.options.map((o) => string(o, 500));
      if (raw.correct !== undefined) {
        if (
          !Number.isInteger(raw.correct) ||
          raw.correct < 0 ||
          raw.correct >= p.options.length
        )
          throw error;
        p.correct = raw.correct;
      }
      if (raw.explanation !== undefined)
        p.explanation = string(raw.explanation, 2000);
    }
    function modelParameters(id: string, input: unknown) {
      const model = slideExperimentById(id);
      if (!model) throw error;
      const parameters = sanitizeParameters(model, input ?? defaults(model));
      for (const c of model.controls) {
        const ticks = (parameters[c.key] - c.min) / c.step;
        if (Math.abs(ticks - Math.round(ticks)) > 1e-6) throw error;
      }
      return parameters;
    }
    if (
      p.kind === "experiment" ||
      raw.experiment !== undefined ||
      raw.parameters !== undefined
    ) {
      p.parameters = modelParameters(raw.experiment ?? "", raw.parameters);
      p.experiment = raw.experiment;
    }
    for (const key of [
      "noTitle", "noText", "noArt", "reveal", "allowOverlap", "localCheck",
    ] as const) {
      if (raw[key] !== undefined && typeof raw[key] !== "boolean") throw error;
      if (raw[key]) p[key] = true;
    }
    if (raw.visual !== undefined) {
      if (p.kind !== "text" || !visuals.has(raw.visual)) throw error;
      p.visual = raw.visual;
    }
    if (
      (p.localCheck && (!hasQuestion(p) || data.kind === "test")) ||
      (p.noTitle && (p.title || p.kind === "question")) ||
      (p.noText && p.text) ||
      (p.noArt && p.kind !== "cover") ||
      (p.reveal && (p.kind !== "text" || p.noText || p.visual))
    )
      throw error;
    const keys = new Set(["formula"]);
    if (!p.noTitle) keys.add("title");
    if (!p.noText) keys.add("text");
    if (p.visual) keys.add("visual");
    if (p.experiment) keys.add("model");
    if (p.question !== undefined) keys.add("question");
    if (hasQuestion(p)) keys.add("answers");
    if (raw.extras !== undefined) {
      if (!Array.isArray(raw.extras) || raw.extras.length > 10) throw error;
      p.extras = raw.extras.map((e) => {
        if (
          !e ||
          typeof e.id !== "string" ||
          !validId.test(e.id) ||
          keys.has("extra-" + e.id) ||
          !["text", "formula", "image", "experiment"].includes(e.kind)
        )
          throw error;
        keys.add("extra-" + e.id);
        if (e.kind === "experiment") {
          if ("alt" in e) throw error;
          return {
            id: e.id,
            kind: e.kind,
            value: e.value,
            parameters: modelParameters(e.value, e.parameters),
          };
        }
        if ("parameters" in e) throw error;
        if (e.kind === "image") {
          if (typeof e.value !== "string" || !mediaId.test(e.value))
            throw error;
          return {
            id: e.id,
            kind: e.kind,
            value: e.value,
            ...(e.alt !== undefined ? { alt: string(e.alt, 300) } : {}),
          };
        }
        if ("alt" in e) throw error;
        return {
          id: e.id,
          kind: e.kind,
          value: string(e.value, e.kind === "formula" ? 1000 : 2000),
        };
      });
    }
    if (raw.layout !== undefined) {
      if (
        !raw.layout ||
        typeof raw.layout !== "object" ||
        Array.isArray(raw.layout)
      )
        throw error;
      p.layout = {};
      for (const [name, b] of Object.entries(raw.layout)) {
        if (
          !keys.has(name) ||
          !b ||
          ![b.x, b.y, b.w].every(Number.isInteger) ||
          b.x < 0 ||
          b.x > 880 ||
          b.y < 0 ||
          b.y > 8000 ||
          b.w < 120 ||
          (b.h !== undefined &&
            (!Number.isInteger(b.h) || b.h < 0 || b.h > 563)) ||
          b.w > 1000 - b.x
        )
          throw error;
        p.layout[name] = { x: b.x, y: b.y, w: b.w, ...(b.h ? { h: b.h } : {}) };
      }
    }
    return p;
  });
  if (
    data.feedback !== undefined &&
    data.feedback !== "each" &&
    data.feedback !== "end"
  )
    throw new Error("Неизвестный режим проверки.");
  if (
    data.kind !== undefined &&
    data.kind !== "lecture" &&
    data.kind !== "test"
  )
    throw new Error("Неизвестный тип материала.");
  return {
    ...(data.kind ? { kind: data.kind } : {}),
    title: string(data.title, 160),
    slides,
    ...(data.feedback ? { feedback: data.feedback } : {}),
  };
}
export function importDecks(text: string): Deck[] {
  if (new TextEncoder().encode(text).length > maxBackupBytes)
    throw new Error("Файл больше 6 МиБ.");
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Не удалось прочитать файл.");
  }
  if (raw?.version !== 1) throw new Error("Неизвестный формат лекции.");
  if (Array.isArray(raw.lessons)) {
    const list = parseLessons(text).map((l) => readDeck(fromLesson(l)));
    if (!list.length) throw new Error("В файле нет лекций.");
    return list;
  }
  return [readDeck(raw.deck)];
}
export type DeckIssue = {
  index: number;
  message: string;
  block: string;
  part?: number | "correct" | "explanation";
};
export function problem(deck: Deck): DeckIssue | undefined {
  if (!deck.title.trim())
    return {
      index: 0,
      block: "deck",
      message:
        deck.kind === "test"
          ? "Введите название теста."
          : "Введите название лекции.",
    };
  if (deck.kind === "test" && !deck.slides.some(hasQuestion))
    return {
      index: 0,
      block: "new-question",
      message: "Добавьте в тест хотя бы один вопрос.",
    };
  for (const [index, s] of deck.slides.entries()) {
    const error = (
      message: string,
      block: string,
      part?: DeckIssue["part"],
    ): DeckIssue => ({
      index,
      message: "Слайд " + (index + 1) + ". " + message,
      block,
      part,
    });
    const math = "Проверьте формулу.";
    if (!validInlineMath(s.title)) return error(math, "title");
    if (!validMarkdownMath(s.text ?? "")) return error(math, "text");
    if (s.formula && !validFormula(s.formula)) return error(math, "formula");
    for (const entry of s.extras ?? []) {
      const key = "extra-" + entry.id;
      if (entry.kind === "image") {
        if (!mediaId.test(entry.value))
          return error("Проверьте изображение.", key);
        continue;
      }
      if (entry.kind === "experiment") continue;
      if (!entry.value.trim())
        return error("Заполните или удалите пустой блок.", key);
      if (
        entry.kind === "formula"
          ? !validFormula(entry.value)
          : !validMarkdownMath(entry.value)
      )
        return error(math, key);
    }
    const prompt = questionPrompt(s);
    if (prompt !== undefined) {
      const key = s.kind === "question" ? "title" : "question";
      if (!prompt.trim()) return error("Введите вопрос.", key);
      if (!validInlineMath(prompt)) return error(math, key);
      const labels = new Set<string>();
      for (const [i, option] of s.options!.entries()) {
        const label = option.trim().replace(/\s+/g, " ").toLowerCase();
        if (!label) return error("Заполните все варианты.", "answers", i);
        if (!validInlineMath(option)) return error(math, "answers", i);
        if (labels.has(label))
          return error("Варианты ответа должны отличаться.", "answers", i);
        labels.add(label);
      }
      if (s.correct === undefined)
        return error("Отметьте верный ответ.", "answers", "correct");
      if (!validInlineMath(s.explanation ?? ""))
        return error(math, "answers", "explanation");
    } else if (
      !s.experiment &&
      !s.visual &&
      !s.extras?.length &&
      ![s.title, s.text, s.formula].some((t) => t?.trim())
    ) {
      return error(
        "Заполните или удалите пустой слайд.",
        s.noTitle ? "text" : "title",
      );
    }
  }
}
export function optionRemoved(slide: Slide, at: number): Partial<Slide> {
  const { correct } = slide;
  return {
    options: slide.options!.filter((_, i) => at !== i),
    correct:
      correct === undefined || correct === at
        ? undefined
        : correct > at
          ? correct - 1
          : correct,
  };
}
