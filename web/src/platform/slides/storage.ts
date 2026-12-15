import { profileKey } from "../host";
import { uniqueId } from "../id";
import {
  maxBytes,
  readDeck,
  validId,
  type Draft,
  type Version,
  type SaveMode,
} from "./deck";

const prefix = () => profileKey("wave2d.slides.v1.");
const last = () => profileKey("wave2d.slides.last");
const authKey = "wave2d.slides.session";
const authOwner = authKey + ".owner";
const inMemory = new Map<string, Draft>();
function needsWarning() {
  return Array.from(inMemory.values()).some((d) => d.dirty);
}
function warnBeforeExit(e: BeforeUnloadEvent) {
  if (needsWarning()) {
    e.preventDefault();
    e.returnValue = true;
  }
}
export function holdUnsaved(d: Draft | undefined) {
  if (d) inMemory.set(prefix(), d);
  else inMemory.delete(prefix());
  if (needsWarning()) window.addEventListener("beforeunload", warnBeforeExit);
  else window.removeEventListener("beforeunload", warnBeforeExit);
}
export function rememberSlide(d: Draft, index: number) {
  try {
    sessionStorage.setItem(
      "wave2d.focus." + d.localId,
      d.deck.slides[index].id,
    );
  } catch {
    /* Optional navigation state */
  }
}
export function slidePosition(d: Draft) {
  try {
    const id = sessionStorage.getItem("wave2d.focus." + d.localId);
    return Math.max(
      0,
      d.deck.slides.findIndex((s) => s.id === id),
    );
  } catch {
    return 0;
  }
}

export class SlideError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function editorKey() {
  try {
    const key = sessionStorage.getItem(authKey) || "";
    if (
      key &&
      (sessionStorage.getItem(authOwner) ?? authKey) !== profileKey(authKey)
    ) {
      rememberEditor("");
      return "";
    }
    return key;
  } catch {
    return "";
  }
}
export function rememberEditor(key: string) {
  try {
    sessionStorage.removeItem(authKey);
    if (key) {
      sessionStorage.setItem(authOwner, profileKey(authKey));
      sessionStorage.setItem(authKey, key);
    } else sessionStorage.removeItem(authOwner);
  } catch {
    /* Memory only when browser storage is disabled. */
  }
}

export async function slidesAPI<T>(
  path: string,
  key = "",
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  const encoded = body === undefined ? undefined : JSON.stringify(body);
  if (encoded && new TextEncoder().encode(encoded).length > maxBytes)
    throw new SlideError(
      413,
      "Лекция больше 512 КиБ. Разделите её на две части.",
    );
  try {
    const response = await fetch("./api/slides/" + path, {
      method,
      credentials:
        path === "rooms" || path.endsWith("/rooms") ? "same-origin" : "omit",
      redirect: "error",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(key ? { Authorization: "Bearer " + key } : {}),
        ...(encoded ? { "Content-Type": "application/json" } : {}),
      },
      body: encoded,
      signal: AbortSignal.timeout(10000),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result)
      throw new SlideError(
        response.ok ? 0 : response.status,
        result?.error || "Сервис лекций недоступен.",
      );
    return result;
  } catch (e) {
    if (e instanceof SlideError) throw e;
    throw new SlideError(0, "Нет связи с сервером.");
  }
}
// A response can be lost after the atomic rename. Verify the exact operation
// before trying the next save, even across a reload or a change of connection.
export async function recover(
  d: Draft,
  key: string,
): Promise<Version | undefined> {
  if (!d.pending) return;
  try {
    const stored = await slidesAPI<Version>(
      "editor/" + d.id + "/" + (d.revision + 1),
      key,
    );
    if (
      stored.id !== d.id ||
      stored.revision !== d.revision + 1 ||
      stored.mutation !== d.pending.mutation
    )
      throw new SlideError(409, "На сервере уже есть другая версия.");
    return stored;
  } catch (e) {
    if (e instanceof SlideError && e.status === 404) return;
    throw e;
  }
}

export async function saveDeck(d: Draft, key: string, mode: SaveMode) {
  const v = await slidesAPI<Version>(
    "editor/" + d.id,
    key,
    {
      base: d.revision,
      mutation: d.mutation,
      mode,
      deck: d.deck,
    },
    "PUT",
  );
  if (
    v.id !== d.id ||
    v.revision !== d.revision + 1 ||
    v.mutation !== d.mutation
  )
    throw new SlideError(0, "Сервер не подтвердил сохранение.");
  return v;
}

// Merge only the acknowledgement. Keystrokes made during the request stay dirty.
export function acknowledged(
  current: Draft,
  sent: Draft,
  saved: Version,
): Draft {
  if (current.id !== sent.id || current.localId !== sent.localId)
    return current;
  return {
    ...current,
    revision: saved.revision,
    published: saved.published,
    pending: undefined,
    dirty: current.mutation !== (sent.pending?.localMutation ?? sent.mutation),
  };
}

export function getDraft(id: string): Draft | undefined {
  const raw = localStorage.getItem(prefix() + id);
  if (!raw) return;
  const d = JSON.parse(raw) as Draft;
  const isId = (value: unknown) =>
    typeof value === "string" && validId.test(value);
  if (
    d.localId !== id ||
    (d.courseId !== undefined && !isId(d.courseId)) ||
    !isId(d.id) ||
    !isId(id) ||
    !Number.isSafeInteger(d.revision) ||
    d.revision < 0 ||
    !Number.isSafeInteger(d.published) ||
    d.published < 0 ||
    d.published > d.revision ||
    !Number.isSafeInteger(d.updated) ||
    !isId(d.mutation) ||
    typeof d.dirty !== "boolean"
  )
    throw new Error("Повреждён черновик.");
  if (
    d.pending &&
    (!isId(d.pending.mutation) ||
      !isId(d.pending.localMutation) ||
      !["draft", "publish", "unpublish"].includes(d.pending.mode))
  )
    throw new Error("Повреждён статус сохранения.");
  return { ...d, deck: readDeck(d.deck) };
}
// The list is a snapshot. Another tab may have continued editing since it opened.
export function removeLocalDraft(snapshot: Draft) {
  const current = getDraft(snapshot.localId);
  if (!current) return;
  if (
    current.pending ||
    current.mutation !== snapshot.mutation ||
    current.id !== snapshot.id ||
    current.revision !== snapshot.revision
  )
    throw Error(
      "Копия изменилась в другой вкладке. Проверьте её перед удалением.",
    );
  localStorage.removeItem(prefix() + snapshot.localId);
}
export function localList() {
  const drafts: Draft[] = [];
  let damaged = 0;
  try {
    for (const name of Object.keys(localStorage))
      if (name.startsWith(prefix())) {
        try {
          const draft = getDraft(name.slice(prefix().length));
          if (draft) drafts.push(draft);
        } catch {
          damaged++;
        }
      }
  } catch {
    return { drafts, warning: "Браузер запрещает хранение черновиков." };
  }
  return {
    drafts: drafts.sort((a, b) => b.updated - a.updated),
    warning: damaged
      ? "Не удалось открыть часть черновиков. Проверьте версии на сервере."
      : "",
  };
}
export function latestDraft() {
  const volatile = inMemory.get(prefix());
  if (volatile) return volatile;
  try {
    let id;
    try {
      id = sessionStorage.getItem(last());
    } catch {
      /* Use the shared pointer */
    }
    id ||= localStorage.getItem(last());
    return id ? getDraft(id) : undefined;
  } catch {
    return undefined;
  }
}
// If a second tab wrote to the same draft, fork it rather than overwriting it.
export function persist(d: Draft, previous?: Draft): Draft {
  let next = d;
  const raw = localStorage.getItem(prefix() + d.localId);
  if (raw) {
    const current = JSON.parse(raw) as Draft;
    if (
      current.revision > d.revision ||
      (current.mutation !== d.mutation &&
        current.mutation !== previous?.mutation)
    )
      next = { ...d, localId: uniqueId() };
  }
  localStorage.setItem(prefix() + next.localId, JSON.stringify(next));
  localStorage.setItem(last(), next.localId);
  try {
    sessionStorage.setItem(last(), next.localId);
  } catch {
    /* localStorage already succeeded */
  }
  return next;
}
