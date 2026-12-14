import { course } from "../course";
import { teachingSteps, type TeachingStep } from "../teaching";
import { quizzes, type QuizSet } from "../quizData";
import { defaults, experimentById } from "../models";
import type { Deck, Slide } from "./deck";

export const visuals = new Map<
  string,
  { lesson: number; step: TeachingStep }
>();
for (const [lesson, steps] of Object.entries(teachingSteps)) {
  for (const step of steps)
    if (step.kind !== "experiment" && step.kind !== "question")
      visuals.set(lesson + "/" + step.id, { lesson: Number(lesson), step });
}
export function lectureDeck(lesson: number): Deck {
  const info = course.find((l) => l.id === lesson);
  if (!info) throw new Error("Лекция не найдена.");
  const slides = teachingSteps[lesson].map((step, i): Slide => {
    const base = { id: "s-" + lesson + "-" + (i + 1), title: step.title };
    if (step.kind === "experiment") {
      const model = experimentById(step.experiment)!;
      return {
        ...base,
        kind: "experiment",
        experiment: model.id,
        parameters: defaults(model),
      };
    }
    if (step.kind === "question")
      return { ...base, kind: "text", text: step.answer, reveal: true };
    return {
      ...base,
      kind: "text",
      text: step.text,
      formula: step.formula,
      visual: lesson + "/" + step.id,
    };
  });
  return { title: info.title, slides };
}
export function quizDeck(quiz: QuizSet): Deck {
  return {
    title: quiz.title,
    feedback: "end",
    slides: quiz.questions.map((q) => ({
      id: q.id,
      kind: "question",
      title: q.prompt,
      options: q.options.slice(),
      correct: q.correct,
      explanation: q.explanation,
    })),
  };
}
export const templates = [
  ...course.map((l) => ({
    id: "lecture/" + l.id,
    title: l.title,
    category: "Лекции",
    count: teachingSteps[l.id].length,
    create: () => lectureDeck(l.id),
  })),
  ...quizzes.map((q) => ({
    id: "practice/" + q.id,
    title: q.title,
    category: "Тесты",
    count: q.questions.length,
    create: () => quizDeck(q),
  })),
];
