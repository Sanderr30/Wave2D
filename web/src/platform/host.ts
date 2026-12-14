/** Replace this adapter to connect an existing LMS, identity service or model. */
import type { AssistantContext } from "./assistantContext";
export type HostConfig = {
  apiBase?: string;
  classroomApiBase?: string;
  loginPath?: string;
  demoLogin?: boolean;
  progress?: boolean;
  assistant?: boolean;
  exam?: boolean;
  parentOrigin?: string;
};
export type Session = {
  user: { id: string; name: string } | null;
  csrfToken?: string;
};
export type Progress = { completed: number[]; viewed: Record<string, string> };
export interface HostAdapter {
  session(): Promise<Session>;
  progress(csrfToken?: string): Promise<Progress>;
  saveProgress(progress: Progress, csrfToken?: string): Promise<void>;
  ask(
    input: {
      question: string;
      lessonId?: number;
      context: string;
      snapshot?: AssistantContext;
    },
    csrfToken?: string,
  ): Promise<string>;
  exam(lessonId: number, csrfToken?: string): Promise<string>;
}
declare global {
  interface Window {
    WAVE2D_CONFIG?: HostConfig;
    wave2dHost?: HostAdapter;
  }
}
export function sameOriginPath(value: string, origin: string) {
  const url = new URL(value, origin);
  if (
    url.origin !== origin ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Адрес сервиса должен быть на том же домене.");
  return url.href;
}
export function validProgress(value: unknown): Progress {
  if (!value || typeof value !== "object")
    throw new Error("Некорректный ответ сервиса прогресса.");
  const p = value as Progress;
  if (
    !Array.isArray(p.completed) ||
    p.completed.some((id) => !Number.isInteger(id) || id < 1 || id > 16) ||
    !p.viewed ||
    typeof p.viewed !== "object" ||
    Array.isArray(p.viewed) ||
    Object.values(p.viewed).some((t) => typeof t !== "string")
  )
    throw new Error("Некорректный ответ сервиса прогресса.");
  return { completed: [...new Set(p.completed)], viewed: { ...p.viewed } };
}
export function httpHost(
  config: HostConfig,
  origin: string,
  request: typeof fetch = fetch,
): HostAdapter {
  const base = sameOriginPath(config.apiBase!.replace(/\/$/, "") + "/", origin);
  async function call(path: string, body?: unknown, csrfToken?: string) {
    const response = await request(base + path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      headers:
        body === undefined
          ? {
              Accept: "application/json",
              ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
            }
          : {
              Accept: "application/json",
              "Content-Type": "application/json",
              ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
            },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw new Error(
        response.status === 401
          ? "Войдите на сайте преподавателя."
          : `Сервис недоступен (${response.status}).`,
      );
    if (response.status === 204) return null;
    return response.json();
  }
  return {
    async session() {
      const s = await call("session");
      if (
        !s ||
        !(
          s.user === null ||
          (typeof s.user?.id === "string" &&
            s.user.id.trim() &&
            typeof s.user.name === "string")
        ) ||
        (s.csrfToken !== undefined && typeof s.csrfToken !== "string")
      )
        throw new Error("Некорректная сессия.");
      return s as Session;
    },
    async progress(token) {
      return validProgress(await call("progress", undefined, token));
    },
    async saveProgress(p, token) {
      await call("progress", validProgress(p), token);
    },
    async ask(input, token) {
      const r = await call("assistant", input, token);
      if (typeof r?.answer !== "string")
        throw new Error("Сервис не вернул текст ответа.");
      return r.answer;
    },
    async exam(lessonId, token) {
      const r = await call("exam", { lessonId }, token);
      if (typeof r?.url !== "string")
        throw new Error("Сервис не вернул ссылку на экзамен.");
      return sameOriginPath(r.url, origin);
    },
  };
}
export function hostConfig(): HostConfig {
  return window.WAVE2D_CONFIG ?? {};
}
export function getHost(): HostAdapter | null {
  const config = hostConfig();
  return (
    window.wave2dHost ??
    (config.apiBase ? httpHost(config, location.origin) : null)
  );
}
const demoSessionKey = "wave2d.demo-session";
const demoUser = { id: "local-demo:student", name: "Демо-студент" };

export function demoLoginEnabled() {
  const config = hostConfig();
  return Boolean(
    config.demoLogin &&
    !config.apiBase &&
    !config.loginPath &&
    !window.wave2dHost,
  );
}

export function readDemoSession(): Session {
  try {
    return {
      user:
        localStorage.getItem(demoSessionKey) === "student" ? demoUser : null,
    };
  } catch {
    return { user: null };
  }
}

export function setDemoSession(signedIn: boolean): {
  session: Session;
  saved: boolean;
} {
  const session = { user: signedIn ? demoUser : null };
  try {
    if (signedIn) localStorage.setItem(demoSessionKey, "student");
    else localStorage.removeItem(demoSessionKey);
    return { session, saved: true };
  } catch {
    return { session, saved: false };
  }
}

export function progressKey(userId?: string) {
  return userId
    ? `wave2d.progress.user.${encodeURIComponent(userId)}`
    : "wave2d.progress.guest";
}
export function readProgress(userId?: string): Progress {
  try {
    const stored = localStorage.getItem(progressKey(userId));
    if (stored) return validProgress(JSON.parse(stored));
    if (!userId)
      return validProgress({
        completed: JSON.parse(localStorage.getItem("wave2d.completed") ?? "[]"),
        viewed: {},
      });
  } catch {
    /* Keep the course usable when storage is blocked. */
  }
  return { completed: [], viewed: {} };
}
export function writeProgress(p: Progress, userId?: string) {
  try {
    localStorage.setItem(progressKey(userId), JSON.stringify(p));
    if (!userId)
      localStorage.setItem("wave2d.completed", JSON.stringify(p.completed));
  } catch {
    /* In-memory state remains available. */
  }
}
/** Event has no user identity. Never post to an arbitrary or wildcard origin. */
export function emitHostEvent(event: {
  type: "wave2d.ready" | "wave2d.viewed" | "wave2d.completed";
  lessonId?: number;
  stepId?: string;
  completed?: boolean;
}) {
  const origin = hostConfig().parentOrigin;
  if (!origin || origin === "*" || window.parent === window) return;
  try {
    const url = new URL(origin);
    if (url.origin !== origin || !["https:", "http:"].includes(url.protocol))
      return;
    window.parent.postMessage({ version: 1, ...event }, origin);
  } catch {
    /* Invalid configuration leaves the standalone course intact. */
  }
}
