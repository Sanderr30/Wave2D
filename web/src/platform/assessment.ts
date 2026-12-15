import index from "./quizIndex.json" with { type: "json" };
export const quizzes = index.tests;
export type QuizInfo = (typeof quizzes)[number];
export const quizById = (id: string) => quizzes.find((q) => q.id === id);
export const audienceIndex = index.audience;
export type QuizQuestion = {
  id: string;
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
};
export type QuizSet = {
  id: string;
  title: string;
  topic: number;
  href: string;
  questions: QuizQuestion[];
};
export function gradeQuiz(
  quiz: Pick<QuizSet, "questions">,
  answers: Record<string, number>,
) {
  const answered = quiz.questions.filter(
    (q) =>
      Number.isInteger(answers[q.id]) &&
      answers[q.id] >= 0 &&
      answers[q.id] < q.options.length,
  ).length;
  return {
    answered,
    total: quiz.questions.length,
    correct: quiz.questions.filter((q) => answers[q.id] === q.correct).length,
    complete: answered === quiz.questions.length,
  };
}
