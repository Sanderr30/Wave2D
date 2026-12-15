import { slidesAPI } from "./storage";
import { atomicDeck } from "./atomicDeck";
import { syllabus } from "../syllabus";
import { course } from "../course";
import { teachingSteps, type TeachingStep } from "../teaching";
import { quizzes, type QuizSet } from "../assessment";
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
    // Exercises keep their original step / bookmark. Use an adjustable
    // model beside the instructions, leaving older saved visuals readable.
    if (step.id.startsWith("task-")) {
      const task = { ...base, kind: "text" as const, text: step.text };
      if (lesson === 16) return { ...task, visual: "16/atomic/orbitals" };
      const model = experimentById(lesson === 8 ? "wave" : info.experiment)!;
      return { ...task, experiment: model.id, parameters: defaults(model) };
    }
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
export function builtInDeck(id: string) {
  if (syllabus.some((s) => "atomic-" + s.id === id))
    return atomicDeck(Number(id.slice(7)));
  if (course.some((l) => String(l.id) === id)) return lectureDeck(Number(id));
}
export function quizDeck(quiz: QuizSet): Deck {
  return {
    kind: "test",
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
  ...syllabus.map((l) => ({
    id: "lecture/atomic-" + l.id,
    title: l.title,
    category: "Атомная физика",
    count: atomicDeck(l.id).slides.length,
    create: () => atomicDeck(l.id),
  })),
  ...quizzes.map((q) => ({
    id: "practice/" + q.id,
    title: q.title,
    category: "Тесты",
    count: q.count,
    create: () => slidesAPI<Deck>("practice/" + q.id + "/template"),
  })),
];
