import { hostConfig, profileKey, demoHeaders } from "./host";
import { uniqueId } from "./id";

export type Room = {
  version: 1;
  sequence: number;
  role: "teacher" | "participant" | "observer";
  code: string;
  modelId: string;
  parameters: Record<string, number>;
  round: number;
  phase: "open" | "revealed";
  question: {
    experiment?: string;
    parameters?: import("./models").Parameters;
    id: string;
    prompt: string;
    options: string[];
    extras?: import("./slides/deck").Extra[];
    text?: string;
    formula?: string;
  };
  title?: string;
  questions?: { id: string; prompt: string; fixed?: Record<string, number> }[];
  ticketRequired?: boolean;
  identified?: boolean;
  demoLogin?: boolean;
  demoIsu?: string;
  tickets?: string[];
  isCorrect?: boolean;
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
    lecture,
  }: {
    token?: string;
    body?: unknown;
    signal?: AbortSignal;
    lecture?: boolean;
  } = {},
): Promise<T> {
  // A slide poll lives with the same-origin lecture store. The optional
  // separate classroom backend only knows about the built-in workshops.
  let base: URL;
  try {
    base = new URL(
      lecture
        ? "./api/classroom"
        : (hostConfig().classroomApiBase ?? "./api/classroom"),
      location.href,
    );
  } catch {
    throw new RoomError(0, "Проверьте адрес сервиса голосования.");
  }
  if (location.protocol === "https:" && base.protocol === "http:")
    throw new RoomError(0, "Для голосования на этом сайте нужен адрес HTTPS.");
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
    const url = base.href.replace(/\/$/, "") + path;
    const options: RequestInit = {
      credentials: "same-origin",
      redirect: "error",
      method: body === undefined ? "GET" : "POST",
      headers: {
        Accept: "application/json",
        ...(base.origin === location.origin ? demoHeaders() : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    };
    // Reusing this exact join body reclaims the original seat even when a
    // ticket was consumed before the response was lost. Stagger the retries
    // across the audience, within the same timeout. Never replay a vote.
    const joining = path.endsWith("/join") && body !== undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(url, options);
        const data = await res.json().catch((error: unknown) => {
          // A connection can break between the headers and the JSON body.
          if (res.ok && error instanceof TypeError) throw error;
          return null;
        });
        if (!res.ok || !data || typeof data !== "object")
          throw new RoomError(
            res.ok || !data?.error ? 503 : res.status,
            data?.error ?? "Сервер голосования временно недоступен.",
          );
        return data;
      } catch (error) {
        if (
          !joining ||
          attempt >= 2 ||
          !(error instanceof TypeError) ||
          controller.signal.aborted
        )
          throw error;
        const delay =
          attempt === 0 ? 80 + Math.random() * 170 : 320 + Math.random() * 420;
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (controller.signal.aborted) throw error;
      }
    }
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
export function browserParticipantId(lectureCode?: string) {
  const name = profileKey(
    lectureCode
      ? "wave2d.classroom.lecture." + lectureCode
      : "wave2d.classroom.client",
  );
  try {
    const value = localStorage.getItem(name);
    if (value) return value;
    const id = uniqueId();
    localStorage.setItem(name, id);
    return id;
  } catch {
    return uniqueId();
  }
}
const teacherTokens = new Map<string, string>();
const participantTokens = new Map<string, string>();

export function roomToken(code: string, lecture = false) {
  if (lecture) code = "lecture." + code;
  try {
    const teacher =
      sessionStorage.getItem(profileKey(`wave2d.room.teacher.${code}`)) ??
      teacherTokens.get(profileKey(code));
    if (teacher) return teacher;
  } catch {
    if (teacherTokens.has(profileKey(code)))
      return teacherTokens.get(profileKey(code));
  }
  try {
    return (
      localStorage.getItem(profileKey(`wave2d.room.participant.${code}`)) ??
      participantTokens.get(profileKey(code))
    );
  } catch {
    return participantTokens.get(profileKey(code));
  }
}
export function saveRoomToken(
  code: string,
  token: string,
  teacher = false,
  lecture = false,
) {
  if (lecture) code = "lecture." + code;
  if (teacher) teacherTokens.set(profileKey(code), token);
  else participantTokens.set(profileKey(code), token);
  try {
    (teacher ? sessionStorage : localStorage).setItem(
      teacher
        ? profileKey(`wave2d.room.teacher.${code}`)
        : profileKey(`wave2d.room.participant.${code}`),
      token,
    );
  } catch {
    /* The in-memory token works until reload. */
  }
}

const pending = new Map<string, string>();
// Keep the idempotency key private to the projector tab until its response
// arrives. Repeating an explicit request after reload reclaims the same room.
export function pendingRoom(scope: string) {
  // A lost response can be replayed only with the same admission policy.
  const mode = demoHeaders()["X-Wave2D-Audience-Demo"] ? "demo." : "";
  const name = profileKey("wave2d.create." + mode + scope);
  let id = pending.get(name);
  if (!id) {
    try {
      id = sessionStorage.getItem(name) || undefined;
    } catch {
      /* use memory */
    }
    if (!id || !/^[a-zA-Z0-9-]{20,80}$/.test(id)) id = uniqueId();
    pending.set(name, id);
    try {
      sessionStorage.setItem(name, id);
    } catch {
      /* use memory */
    }
  }
  return {
    id,
    done() {
      pending.delete(name);
      try {
        sessionStorage.removeItem(name);
      } catch {
        /* use memory */
      }
    },
  };
}
