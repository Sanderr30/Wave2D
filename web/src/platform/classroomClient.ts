import { uniqueId } from "./id";
import { hostConfig } from "./host";

export type Room = {
  version: 1;
  sequence: number;
  role: "teacher" | "participant" | "observer";
  code: string;
  modelId: string;
  parameters: Record<string, number>;
  round: number;
  phase: "open" | "revealed";
  question: { id: string; prompt: string; options: string[] };
  participants: number;
  answered: number;
  expiresAt: number;
  ownChoice?: number | null;
  counts?: number[];
  correct?: number;
  explanation?: string;
};
export class RoomError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export async function roomRequest<T>(
  path: string,
  {
    token,
    body,
    signal,
  }: { token?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const base = new URL(
    hostConfig().classroomApiBase ?? "/api/classroom",
    location.origin,
  );
  if (
    !["http:", "https:"].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash
  )
    throw new RoomError(0, "Проверьте адрес сервиса голосования.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const res = await fetch(base.href.replace(/\/$/, "") + path, {
      credentials: "omit",
      method: body === undefined ? "GET" : "POST",
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || typeof data !== "object")
      throw new RoomError(
        res.ok ? 503 : res.status,
        data?.error ?? "Сервис голосования не ответил в формате API.",
      );
    return data;
  } catch (e) {
    if (e instanceof RoomError || signal?.aborted) throw e;
    throw new RoomError(
      0,
      "Не удалось связаться с сервисом голосования. Попробуйте ещё раз.",
    );
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}

export function newerRoom(previous: Room | null, next: Room) {
  return !previous ||
    next.code !== previous.code ||
    next.sequence >= previous.sequence
    ? next
    : previous;
}
export function browserParticipantId() {
  try {
    const value = localStorage.getItem("wave2d.classroom.client");
    if (value) return value;
    const id = uniqueId();
    localStorage.setItem("wave2d.classroom.client", id);
    return id;
  } catch {
    return uniqueId();
  }
}
const teacherTokens = new Map<string, string>();
const participantTokens = new Map<string, string>();

export function roomToken(code: string) {
  try {
    const teacher =
      sessionStorage.getItem(`wave2d.room.teacher.${code}`) ??
      teacherTokens.get(code);
    if (teacher) return teacher;
  } catch {
    if (teacherTokens.has(code)) return teacherTokens.get(code);
  }
  try {
    return (
      localStorage.getItem(`wave2d.room.participant.${code}`) ??
      participantTokens.get(code)
    );
  } catch {
    return participantTokens.get(code);
  }
}
export function saveRoomToken(code: string, token: string, teacher = false) {
  (teacher ? teacherTokens : participantTokens).set(code, token);
  try {
    (teacher ? sessionStorage : localStorage).setItem(
      `wave2d.room.${teacher ? "teacher" : "participant"}.${code}`,
      token,
    );
  } catch {
    /* The in-memory token works until reload. */
  }
}
