import type { Meta, SaveMode } from "./deck";
import { validId } from "./deck";
import { uniqueId } from "../id";
import { course } from "../course";
import { quizzes } from "../quizData";
import { teachingSteps } from "../teaching";

export type Item = { kind: "deck" | "lecture" | "practice"; id: string };
export type Course = {
  id: string;
  title: string;
  items: Item[];
  published: number;
  revision: number;
  updated: number;
  mutation?: string;
  damaged?: boolean;
};
export type Resource = Item & {
  title: string;
  description: string;
  available: boolean;
  count: number;
};
export function itemKey(item: Item) {
  return item.kind + "/" + item.id;
}
export function catalog(decks: Meta[]): Resource[] {
  return [
    ...decks
      .filter((d) => !d.damaged)
      .map((d) => ({
        kind: "deck" as const,
        id: d.id,
        title: d.title || "Без названия",
        count: d.count,
        available: !!d.published,
        description: d.published
          ? d.published === d.revision
            ? "Презентация"
            : "Опубликована v" + d.published
          : "Черновик",
      })),
    ...course.map((l) => ({
      kind: "lecture" as const,
      id: String(l.id),
      title: l.title,
      count: teachingSteps[l.id].length,
      available: true,
      description: l.group,
    })),
    ...quizzes.map((q) => ({
      kind: "practice" as const,
      id: q.id,
      title: q.title,
      count: q.questions.length,
      available: true,
      description: "Тест",
    })),
  ];
}
export function itemHref(item: Item, from: string) {
  const url =
    item.kind === "lecture" ? "show/" + item.id + "/0" : itemKey(item);
  return "#" + url + "?course=" + from;
}

export type CourseDraft = Course & {
  localId: string;
  token: string;
  pending?: { mode: SaveMode; mutation: string };
};
export function newCourse(c?: Course): CourseDraft {
  return {
    ...(c ?? {
      id: uniqueId(),
      title: "",
      items: [],
      published: 0,
      revision: 0,
      updated: Date.now(),
    }),
    localId: uniqueId(),
    token: uniqueId(),
  };
}

const prefix = "wave2d.courses.v1.";
// Keep an in-memory copy across hash navigation if device storage is full.
const unsaved = new Map<string, { draft: CourseDraft; diskToken: string }>();
export const volatileCourse = (c: CourseDraft) => unsaved.has(c.localId);
export function localCourses() {
  const drafts: CourseDraft[] = [];
  let damaged = false;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      try {
        const c = JSON.parse(localStorage.getItem(key)!) as CourseDraft;
        const id = (v: unknown) => typeof v === "string" && validId.test(v);
        if (
          !c ||
          !id(c.id) ||
          prefix + c.localId !== key ||
          !id(c.localId) ||
          !id(c.token) ||
          !Number.isSafeInteger(c.updated) ||
          !Number.isSafeInteger(c.revision) ||
          c.revision < 0 ||
          !Number.isSafeInteger(c.published) ||
          c.published < 0 ||
          c.published > c.revision ||
          typeof c.title !== "string" ||
          c.title.length > 160 ||
          !Array.isArray(c.items) ||
          c.items.length > 100 ||
          c.items.some(
            (it) =>
              !["lecture", "deck", "practice"].includes(it.kind) || !id(it.id),
          ) ||
          new Set(c.items.map(itemKey)).size !== c.items.length ||
          (c.pending &&
            (!id(c.pending.mutation) ||
              !["draft", "publish", "unpublish"].includes(c.pending.mode)))
        )
          throw new Error();
        if (!unsaved.has(c.localId)) drafts.push(c);
      } catch {
        damaged = true;
      }
    }
  } catch {
    damaged = true;
  }
  drafts.push(...Array.from(unsaved.values(), (entry) => entry.draft));
  return { drafts: drafts.sort((a, b) => b.updated - a.updated), damaged };
}
export function keepCourse(next: CourseDraft, prior: CourseDraft) {
  const previousId = next.localId;
  let expected = unsaved.get(previousId)?.diskToken ?? prior.token;
  try {
    const data = localStorage.getItem(prefix + previousId);
    if (data && JSON.parse(data).token !== expected) {
      next = { ...next, localId: uniqueId() };
      expected = next.token;
    }
    localStorage.setItem(prefix + next.localId, JSON.stringify(next));
    unsaved.delete(previousId);
  } catch {
    unsaved.delete(previousId);
    unsaved.set(next.localId, { draft: next, diskToken: expected });
  }
  return next;
}
export function dropCourse(draft: CourseDraft) {
  const entry = unsaved.get(draft.localId);
  if (entry && entry.draft.token !== draft.token) return;
  if (entry) unsaved.delete(draft.localId);
  const key = prefix + draft.localId,
    raw = localStorage.getItem(key);
  if (raw && JSON.parse(raw).token === (entry?.diskToken ?? draft.token))
    localStorage.removeItem(key);
}
export function arrangeCourse(items: Item[], from: number, to: number) {
  if (
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length ||
    from === to
  )
    return items;
  const result = items.slice();
  result.splice(to, 0, result.splice(from, 1)[0]);
  return result;
}
