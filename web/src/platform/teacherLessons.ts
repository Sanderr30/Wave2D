import { experimentById } from "./models";
import type { QuizQuestion } from "./quizData";

export type TeacherLesson = {
  id: string;
  title: string;
  text: string;
  experiment: string;
  questions: QuizQuestion[];
};

export const lessonLimit = 1024 * 1024;
export const example: TeacherLesson = {
  id: "spring-period",
  title: "От чего зависит период пружины?",
  text: String.raw`Пружина жёсткостью $k=4$ Н/м удерживает груз. Отключите затухание и измерьте время между двумя соседними максимумами.

$$T = 2\pi\sqrt{m/k}$$

1. Сравните результаты для 1 и 4 кг.
2. Удвойте начальное смещение. Изменился ли период?`,
  experiment: "oscillator",
  questions: [
    {
      id: "q1",
      prompt:
        "Что произойдёт с периодом, если увеличить массу в четыре раза при прежней жёсткости?",
      options: ["Удвоится", "Увеличится в четыре раза", "Не изменится"],
      correct: 0,
      explanation:
        "Период пропорционален квадратному корню из массы. При переходе от 1 к 4 кг он вырастет с π до 2π секунд.",
    },
  ],
};

// Reconstruct only allowed fields. Never render a path, component or script from JSON.
export function parseLessons(source: string): TeacherLesson[] {
  if (new TextEncoder().encode(source).length > lessonLimit)
    throw new Error("Сборник превышает 1 МиБ.");
  let data;
  try {
    data = JSON.parse(source);
  } catch {
    throw new Error("Проверьте синтаксис файла JSON.");
  }
  if (
    data?.version !== 1 ||
    !Array.isArray(data.lessons) ||
    data.lessons.length > 100
  )
    throw new Error("Нужен сборник версии 1 из 100 занятий или меньше.");
  const ids = new Set<string>();
  return data.lessons.map((lesson: TeacherLesson, i: number) => {
    const prefix = "Занятие " + (i + 1) + ". ";
    const check = (v: unknown, limit: number, field: string) => {
      if (typeof v !== "string" || !v.trim() || v.length > limit)
        throw new Error(
          prefix + field + ". Введите от 1 до " + limit + " символов.",
        );
      return v;
    };
    if (
      typeof lesson?.id !== "string" ||
      !/^[a-z0-9][a-z0-9-]{0,63}$/.test(lesson.id) ||
      ids.has(lesson.id)
    )
      throw new Error(
        prefix +
          "Укажите уникальный адрес до 64 знаков из строчных латинских букв, цифр и дефисов.",
      );
    ids.add(lesson.id);
    const title = check(lesson.title, 160, "Название");
    if (lesson.experiment !== "" && !experimentById(lesson.experiment))
      throw new Error(prefix + "Модель не найдена.");
    if (!Array.isArray(lesson.questions) || lesson.questions.length > 30)
      throw new Error(prefix + "Можно добавить до 30 вопросов.");
    const text =
      lesson.text === "" && lesson.questions.length
        ? ""
        : check(lesson.text, 50000, "Текст занятия");
    const questions = lesson.questions.map((q, index) => {
      const field = "Вопрос " + (index + 1);
      const prompt = check(q?.prompt, 1000, field);
      if (
        !Array.isArray(q.options) ||
        q.options.length < 2 ||
        q.options.length > 6 ||
        !Number.isInteger(q.correct) ||
        q.correct < 0 ||
        q.correct >= q.options.length
      )
        throw new Error(
          prefix + field + ". Укажите от 2 до 6 вариантов и выберите верный.",
        );
      const options = q.options.map((o) =>
        check(o, 500, field + ", вариант ответа").trim(),
      );
      if (new Set(options).size !== options.length)
        throw new Error(prefix + field + ". Варианты должны отличаться.");
      return {
        id: "q" + (index + 1),
        prompt,
        options,
        correct: q.correct,
        explanation: check(q.explanation, 2000, field + ", разбор"),
      };
    });
    return {
      id: lesson.id,
      title,
      text,
      experiment: lesson.experiment,
      questions,
    };
  });
}
