/** Replace this adapter to connect an existing LMS, identity service or model. */
import type { AssistantContext } from "./assistantContext";
export type HostConfig = {
  apiBase?: string;
  classroomApiBase?: string;
  loginPath?: string;
  logoutPath?: string;
  mockItmoId?: boolean;
  menuExperiments?: boolean;
  menuTests?: boolean;
  demoLogin?: boolean; // Older deployment configuration
  progress?: boolean;
  assistant?: boolean;
  exam?: boolean;
  parentOrigin?: string;
};
export type Session = {
  user: { id: string; name: string; role?: string } | null;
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
export const profiles = [
  { role: "student", title: "Студент", name: "Анна Волкова" },
  { role: "teacher", title: "Преподаватель", name: "Михаил Соколов" },
  { role: "admin", title: "Администратор", name: "Мария Орлова" },
] as const;
export type Profile = (typeof profiles)[number]["role"];
const profileStorage = "wave2d.itmo.profile";
let localRole: Profile | null | undefined;

export function mockLoginEnabled() {
  const config = hostConfig();
  return Boolean(
    (config.mockItmoId ?? config.demoLogin) &&
    !config.apiBase &&
    !config.loginPath &&
    !config.logoutPath &&
    !window.wave2dHost,
  );
}

function profileSession(role?: string | null): Session {
  const profile = profiles.find((p) => p.role === role);
  return {
    user: profile
      ? {
          id: "local-demo:" + profile.role,
          name: profile.name,
          role: profile.role,
        }
      : null,
  };
}

export function readMockSession(): Session {
  if (localRole !== undefined) return profileSession(localRole);
  try {
    let role = sessionStorage.getItem(profileStorage);
    if (!role && localStorage.getItem("wave2d.demo-session") === "student") {
      role = "student";
      sessionStorage.setItem(profileStorage, role);
      localStorage.removeItem("wave2d.demo-session");
    }
    return profileSession(role);
  } catch {
    return { user: null };
  }
}

// Presentation access is per projector tab and applies only to newly created rooms.
const demoLoginKey = "wave2d.presentation.demoLogin";
let inMemoryDemo: boolean | undefined;
export function audienceDemo() {
  if (inMemoryDemo !== undefined) return inMemoryDemo;
  try {
    return sessionStorage.getItem(demoLoginKey) === "1";
  } catch {
    return false;
  }
}
export function setAudienceDemo(value: boolean) {
  inMemoryDemo = value;
  try {
    if (value) sessionStorage.setItem(demoLoginKey, "1");
    else sessionStorage.removeItem(demoLoginKey);
  } catch {
    /* use memory in this tab */
  }
}

// The API accepts this tab-specific selector only on its opted-in loopback
// listener. The site adapter sends a separately verified server-side identity.
export function demoHeaders(): Record<string, string> {
  if (typeof window === "undefined" || !mockLoginEnabled()) return {};
  const role = readMockSession().user?.role;
  if (!role) return {};
  const headers: Record<string, string> = { "X-Wave2D-Demo": role };
  if ((role === "admin" || role === "teacher") && audienceDemo())
    headers["X-Wave2D-Audience-Demo"] = "1";
  return headers;
}

export type AccessStatus = {
  role: Profile | "guest";
  mock: boolean;
  enabled: boolean;
  legacyArchive?: boolean;
  isu?: string;
  publicURL?: string;
  localPresenter?: boolean;
};
export async function serverAccess(): Promise<AccessStatus> {
  const response = await fetch("./api/slides/status", {
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    headers: { Accept: "application/json", ...demoHeaders() },
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw Error("Не удалось проверить доступ к курсу.");
  const access = await response.json();
  if (
    !access ||
    !["guest", "teacher", "admin", "student"].includes(access.role) ||
    typeof access.mock !== "boolean"
  )
    throw Error("Сервис доступа недоступен.");
  return access;
}
export function clearOldAccess() {
  try {
    sessionStorage.removeItem("wave2d.slides.session");
    sessionStorage.removeItem("wave2d.slides.session.owner");
  } catch {
    /* Storage is optional. */
  }
}
export function setMockSession(role: Profile | null) {
  setAudienceDemo(false);
  localRole = role;
  const session = profileSession(role);
  try {
    if (role) sessionStorage.setItem(profileStorage, role);
    else sessionStorage.removeItem(profileStorage);
    return { session, saved: true };
  } catch {
    return { session, saved: false };
  }
}

// Select the namespace before mounting anything that reads drafts or room tokens.
// Site IDs and local demonstration roles deliberately use different namespaces.
let siteScope: string | undefined;
export function bindSiteProfile(session: Session) {
  siteScope = session.user
    ? "site.user." + encodeURIComponent(session.user.id) + "."
    : "site.guest.";
}
export function profileKey(key: string) {
  if (typeof window === "undefined") return key;
  if (siteScope !== undefined) return siteScope + key;
  if (!mockLoginEnabled()) return key;
  const id = readMockSession().user?.id;
  return id ? id + "." + key : key;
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
