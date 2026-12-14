import {
  defaults,
  experimentById,
  sanitizeParameters,
  type Parameters,
} from "../models";
import { parseLessons, type TeacherLesson } from "../teacherLessons";
import { uniqueId } from "../id";
import katex from "katex";
import { mathOptions } from "../MathBlock";

export type Slide = {
  id: string;
  kind: "cover" | "text" | "question" | "experiment";
  title: string;
  text?: string;
  formula?: string;
  experiment?: string;
  parameters?: Parameters;
  options?: string[];
  correct?: number;
  explanation?: string;
};
export type Deck = { title: string; slides: Slide[] };
export type Meta = {
  id: string;
  title: string;
  revision: number;
  published: number;
  updated: number;
  count: number;
  questions: number;
  damaged?: boolean;
};
export type Version = Meta & { deck: Deck; mutation?: string };
export type Draft = {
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
export type SaveMode = "draft" | "publish" | "unpublish";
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
    const model = experimentById(experiment)!;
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
  const model = experimentById(experiment)!;
  const title =
    slide.title === experimentById(slide.experiment ?? "")?.title
      ? model.title
      : slide.title;
  return { experiment, parameters: defaults(model), title };
}
export function validFormula(value: string) {
  if (!value.trim()) return true;
  try {
    katex.renderToString(value, { ...mathOptions, throwOnError: true });
    return true;
  } catch {
    return false;
  }
}
export function exampleDeck(): Deck {
  const title = "Гармонические колебания";
  return {
    title,
    slides: [
      {
        ...blankSlide("cover"),
        title,
        text: "Груз на пружине. От чего зависит период?",
      },
      {
        ...blankSlide("text"),
        title: "Период колебаний",
        text: "Для малых колебаний без трения период зависит от массы груза и жёсткости пружины. Амплитуда в формулу не входит.",
        formula: "T = 2\\pi\\sqrt{\\frac{m}{k}}",
      },
      {
        ...blankSlide("experiment"),
        title: "Масса и период",
        text: "Увеличьте массу с 1 до 4 кг. Сравните периоды при нулевом затухании.",
      },
      {
        ...blankSlide("question"),
        title: "Как изменится период, если увеличить массу в четыре раза?",
        text: "Жёсткость пружины постоянна. Трения нет.",
        options: [
          "Удвоится",
          "Увеличится в четыре раза",
          "Не изменится",
          "Уменьшится вдвое",
        ],
        correct: 0,
        explanation:
          "Период пропорционален квадратному корню из массы. Корень из четырёх равен двум.",
      },
    ],
  };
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
    revision: v.revision,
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
    if (p.kind === "question") {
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
    if (p.kind === "experiment") {
      const model = experimentById(raw.experiment || "");
      if (!model) throw error;
      p.experiment = model.id;
      p.parameters = sanitizeParameters(
        model,
        raw.parameters ?? defaults(model),
      );
      for (const c of model.controls) {
        const ticks = (p.parameters[c.key] - c.min) / c.step;
        if (Math.abs(ticks - Math.round(ticks)) > 1e-6) throw error;
      }
    }
    return p;
  });
  return { title: string(data.title, 160), slides };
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
export function problem(
  deck: Deck,
): { index: number; message: string } | undefined {
  if (!deck.title.trim())
    return { index: 0, message: "Введите название лекции." };
  for (const [index, s] of deck.slides.entries()) {
    let message = "";
    if (s.formula && !validFormula(s.formula))
      return {
        index,
        message: "Слайд " + (index + 1) + ". Проверьте формулу.",
      };
    if (s.kind === "question") {
      const labels = s.options!.map((o) =>
        o.trim().replace(/\s+/g, " ").toLowerCase(),
      );
      if (!s.title.trim()) message = "Введите вопрос.";
      else if (labels.includes("")) message = "Заполните все варианты.";
      else if (new Set(labels).size !== labels.length)
        message = "Варианты ответа должны отличаться.";
      else if (s.correct === undefined) message = "Отметьте верный ответ.";
    } else if (
      s.kind !== "experiment" &&
      ![s.title, s.text, s.formula].some((t) => t?.trim())
    )
      message = "Заполните или удалите пустой слайд.";
    if (message)
      return { index, message: "Слайд " + (index + 1) + ". " + message };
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
export function publicLink(id: string) {
  const url = new URL(location.href);
  url.search = "";
  url.hash = "deck/" + id;
  return url.href;
}
