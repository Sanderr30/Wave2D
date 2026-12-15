import { useEffect, useState } from "react";
import type { AssistantContext } from "./assistantContext";
import type { QuizQuestion } from "./assessment";

export function useStudyCapabilities(enabled = true) {
  const [capabilities, set] = useState({
    available: false,
    searchAvailable: false,
  });
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    fetch("./api/study/status", { signal: abort.signal, credentials: "omit" })
      .then(async (response) => {
        if (!response.ok) return;
        const body = await response.json();
        if (!abort.signal.aborted)
          set({
            available: body.available === true,
            searchAvailable: body.searchAvailable === true,
          });
      })
      .catch(() => {});
    return () => abort.abort();
  }, [enabled]);
  return capabilities;
}

export function useStudyAvailable(enabled = true) {
  return useStudyCapabilities(enabled).available;
}

async function requestStudy<T>(
  operation: "ask" | "quiz" | "search",
  payload: object,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`./api/study/${operation}`, {
    method: "POST",
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    throw new Error(body?.error || "Сервис помощника сейчас недоступен.");
  }
  return body as T;
}

export async function askStudy(
  question: string,
  context: AssistantContext,
  signal: AbortSignal,
) {
  const { answer } = await requestStudy<{ answer: string }>(
    "ask",
    { question, context },
    signal,
  );
  return answer;
}

export async function generatePractice(topic: string, signal: AbortSignal) {
  const { questions } = await requestStudy<{
    questions: Omit<QuizQuestion, "id">[];
  }>("quiz", { topic }, signal);
  return questions.map((question, i) => ({
    ...question,
    id: `generated-${i}`,
  }));
}

export type LectureSearchResult = {
  href: string;
  title: string;
  label: string;
  text: string;
  formula?: string;
};

export async function searchLectures(query: string, signal: AbortSignal) {
  const { results } = await requestStudy<{ results: LectureSearchResult[] }>(
    "search",
    { query },
    signal,
  );
  if (!Array.isArray(results))
    throw new Error("Результаты ИИ-поиска недоступны.");
  return results;
}
