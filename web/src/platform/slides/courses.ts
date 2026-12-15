import { profileKey } from "../host";
import type { Meta, SaveMode } from "./deck";
import { validId } from "./deck";
import { uniqueId } from "../id";
import { course } from "../course";
import { quizzes } from "../assessment";
import { templates } from "./templates";
import { experiments } from "../models";
import { workshops } from "../workshops";
import { syllabus } from "../syllabus";

export type Item = {
  kind: "deck" | "lecture" | "practice" | "lab" | "sandbox";
  id: string;
  /** References to other items in this course, scoped to this lecture. */
  tests?: string[];
  hidden?: boolean;
};
export type Course = {
  id: string;
  title: string;
  items: Item[];
  published: number;
  revision: number;
  updated: number;
  unchanged?: boolean;
  mutation?: string;
  damaged?: boolean;
};
export type Resource = Item & {
  title: string;
  description: string;
  available: boolean;
  count: number;
  format?: Meta["kind"];
  questions?: number;
  updated?: number;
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
        updated: d.updated,
        format: d.kind,
        questions: d.questions,
        available: !!d.published,
        description: d.published
          ? d.published === d.revision
            ? d.kind === "test"
              ? "Тест"
              : "Лекция"
            : "Опубликована v" + d.published
          : "Черновик",
      })),
    ...templates.map((t) => {
      const [kind, id] = t.id.split("/");
      return {
        kind: kind as Item["kind"],
        id,
        title: t.title,
        count: t.count,
        available: true,
        description:
          kind === "practice"
            ? "Тест"
            : id.startsWith("atomic-")
              ? "Атомная физика"
              : "Общая физика",
      };
    }),
    ...experiments.map((e) => ({
      kind: "lab" as const,
      id: e.id,
      title: e.title,
      count: 0,
      available: true,
      description: "График · " + e.category,
    })),
    ...workshops.map((w) => ({
      kind: "sandbox" as const,
      id: w.id,
      title: w.title,
      count: 0,
      available: true,
      description: "Опыт · " + w.category,
    })),
    {
      kind: "sandbox",
      id: "quantum",
      title: "Волновой пакет в потенциале",
      count: 0,
      available: true,
      description: "Опыт · Квантовая физика",
    },
  ];
}
export type Section = "lectures" | "tests" | "experiments";
export function sectionOf(r: Resource): Section {
  if (r.kind === "lab" || r.kind === "sandbox") return "experiments";
  if (r.kind === "practice" || r.format === "test") return "tests";
  return "lectures";
}

function withTests(item: Item, tests: string[]): Item {
  const { kind, id } = item;
  return {
    kind,
    id,
    ...(item.hidden ? { hidden: true } : {}),
    ...(tests.length ? { tests } : {}),
  };
}

// Adding a test through a lecture also includes it in the course. Unlinking
// it only affects that lecture, since other lectures can share the same test.
export function assignTests(
  items: Item[],
  lecture: string,
  selected: Resource[],
) {
  const tests = new Map(
    selected
      .filter((r) => sectionOf(r) === "tests")
      .map((r) => [itemKey(r), r]),
  );
  const target = items.find((i) => itemKey(i) === lecture);
  if (
    !target ||
    (target.kind !== "lecture" && target.kind !== "deck") ||
    tests.has(lecture)
  )
    return items;
  const keys = [...tests.keys()];
  if (
    (target.tests?.length ?? 0) === keys.length &&
    keys.every((k, i) => target.tests?.[i] === k)
  )
    return items;
  const included = new Set(items.map(itemKey));
  const result = items.map((i) => (i === target ? withTests(i, keys) : i));
  for (const [key, { kind, id }] of tests) {
    if (!included.has(key)) result.push({ kind, id });
  }
  return result;
}

export function removeMaterial(items: Item[], key: string) {
  return items
    .filter((i) => itemKey(i) !== key)
    .map((i) =>
      i.tests?.includes(key)
        ? withTests(
            i,
            i.tests.filter((k) => k !== key),
          )
        : i,
    );
}

export function lectureTests(
  course: Course | undefined,
  lecture: string,
  resources: Map<string, Resource>,
) {
  const links = course?.items.find((i) => itemKey(i) === lecture)?.tests ?? [];
  const members = new Set(course?.items.map(itemKey));
  return links
    .map((k) => (members.has(k) ? resources.get(k) : undefined))
    .filter((r): r is Resource => !!r?.available && sectionOf(r) === "tests");
}
export const atomicId = "wave2d-atomic",
  generalId = "wave2d-general";
const groups = (kind: Item["kind"], ids: string[]): Item[] =>
  ids.map((id) => ({ kind, id }));
const atomicTests = new Map([
  [1, "polarizers"],
  [7, "superposition"],
  [8, "quantum"],
]);
const atomicLabs = [
  "malus",
  "attenuation",
  "blackbody",
  "compton",
  "spectrum",
  "gaussian",
  "box",
  "tunnel",
  "quantum-oscillator",
  "coherent-oscillator",
  "qubit",
  "bell",
  "morse",
  "fermi",
  "intrinsic",
  "diode",
];
const builtins: Course[] = [
  {
    id: atomicId,
    title: "Атомная физика",
    published: 0,
    revision: 0,
    updated: 0,
    items: [
      ...syllabus.map((l) => {
        const test = atomicTests.get(l.id);
        return withTests(
          { kind: "lecture", id: "atomic-" + l.id },
          test ? ["practice/" + test] : [],
        );
      }),
      ...groups("practice", [...atomicTests.values()]),
      ...groups("lab", atomicLabs),
      ...groups("sandbox", ["polarizers", "superposition", "quantum"]),
    ],
  },
  {
    id: generalId,
    title: "Общая физика",
    published: 0,
    revision: 0,
    updated: 0,
    items: [
      ...course.map((l) =>
        withTests(
          { kind: "lecture", id: String(l.id) },
          quizzes
            .filter((q) => q.topic === l.id)
            .map((q) => "practice/" + q.id),
        ),
      ),
      ...groups(
        "practice",
        quizzes.map((q) => q.id),
      ),
      ...groups(
        "lab",
        experiments
          .filter(
            (e) =>
              !atomicLabs.includes(e.id) ||
              [
                "malus",
                "spectrum",
                "gaussian",
                "box",
                "tunnel",
                "quantum-oscillator",
                "coherent-oscillator",
              ].includes(e.id),
          )
          .map((e) => e.id),
      ),
      ...groups("sandbox", [...workshops.map((w) => w.id), "quantum"]),
    ],
  },
];
// A publication with a built-in ID supersedes the bundled syllabus. Revoking
// that publication returns the bundled course, including on static deployments.
export function allCourses(server: Course[] = []): Course[] {
  return [
    ...builtins.map(
      (b) =>
        server.find((s) => s.id === b.id) ?? {
          ...b,
          items: b.items.map((i) => withTests(i, i.tests?.slice() ?? [])),
        },
    ),
    ...server.filter((c) => !builtins.some((b) => b.id === c.id)),
  ];
}
export function courseHref(id: string, section: Section = "lectures") {
  const route =
    id === atomicId
      ? "#program"
      : id === generalId
        ? "#topics"
        : "#course/" + id;
  return route + (section === "lectures" ? "" : "?tab=" + section);
}
export function fromCourse() {
  const id = new URLSearchParams(globalThis.location?.hash.split("?")[1]).get(
    "course",
  );
  return id && validId.test(id) ? id : undefined;
}
export function fromLecture() {
  const key = new URLSearchParams(globalThis.location?.hash.split("?")[1]).get(
    "lecture",
  );
  if (!key) return;
  if (key.startsWith("deck/") && validId.test(key.slice(5))) return key;
  if (key.startsWith("lecture/") && templates.some((t) => t.id === key))
    return key;
}

function withLecture(href: string, lecture?: string) {
  return lecture
    ? href +
        (href.includes("?") ? "&" : "?") +
        "lecture=" +
        encodeURIComponent(lecture)
    : href;
}
export function withCourse(href: string, id = fromCourse()) {
  const url = id
    ? href + (href.includes("?") ? "&" : "?") + "course=" + id
    : href;
  return /^#(sandbox|practice)\//.test(url)
    ? withLecture(url, fromLecture())
    : url;
}
export function itemHref(
  item: Pick<Resource, "kind" | "id" | "format">,
  from?: string,
  asTest = false,
  lecture?: string,
) {
  let url = itemKey(item);
  if (item.kind === "lecture")
    url = item.id.startsWith("atomic-")
      ? "materials/" + item.id.slice(7)
      : "lecture/" + item.id;
  if (item.kind === "deck") {
    if (!asTest && item.format !== "test") url = "plan/" + item.id;
  }
  return withLecture("#" + url + (from ? "?course=" + from : ""), lecture);
}

export function testExit(legacy = false) {
  const course = fromCourse();
  const lecture = fromLecture();
  if (lecture) {
    const [kind, id] = lecture.split("/");
    return {
      href: itemHref(
        { kind: kind === "deck" ? "deck" : "lecture", id },
        course,
      ),
      label: "К лекции",
    };
  }
  if (course) return { href: courseHref(course, "tests"), label: "К курсу" };
  return legacy
    ? { href: "#practice", label: "К тестам" }
    : { href: "#course", label: "К курсам" };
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

const prefix = () => profileKey("wave2d.courses.v1.");
// Keep an in-memory copy across hash navigation if device storage is full.
type WorkingCopies = Map<string, { draft: CourseDraft; diskToken: string }>;
const copies = new Map<string, WorkingCopies>();
function unsaved() {
  const key = prefix();
  let active = copies.get(key);
  if (!active) {
    active = new Map();
    copies.set(key, active);
  }
  return active;
}
export const volatileCourse = (c: CourseDraft) => unsaved().has(c.localId);
function validLinks(items: Item[]) {
  const keys = new Set(items.map(itemKey));
  if (keys.size !== items.length) return false;
  return items.every(
    (i) =>
      i.tests === undefined ||
      ((i.kind === "lecture" || i.kind === "deck") &&
        Array.isArray(i.tests) &&
        i.tests.length < items.length &&
        new Set(i.tests).size === i.tests.length &&
        i.tests.every(
          (k) =>
            keys.has(k) && k !== itemKey(i) && /^(deck|practice)\//.test(k),
        )),
  );
}
export function localCourses() {
  const drafts: CourseDraft[] = [];
  let damaged = false;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix())) continue;
      try {
        const c = JSON.parse(localStorage.getItem(key)!) as CourseDraft;
        const id = (v: unknown) => typeof v === "string" && validId.test(v);
        if (
          !c ||
          !id(c.id) ||
          prefix() + c.localId !== key ||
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
              !["lecture", "deck", "practice", "lab", "sandbox"].includes(
                it.kind,
              ) ||
              !id(it.id) ||
              (it.hidden !== undefined && typeof it.hidden !== "boolean"),
          ) ||
          !validLinks(c.items) ||
          (c.pending &&
            (!id(c.pending.mutation) ||
              !["draft", "publish", "unpublish"].includes(c.pending.mode)))
        )
          throw new Error();
        if (!unsaved().has(c.localId)) drafts.push(c);
      } catch {
        damaged = true;
      }
    }
  } catch {
    damaged = true;
  }
  drafts.push(...Array.from(unsaved().values(), (entry) => entry.draft));
  return { drafts: drafts.sort((a, b) => b.updated - a.updated), damaged };
}
export function keepCourse(next: CourseDraft, prior: CourseDraft) {
  const previousId = next.localId;
  let expected = unsaved().get(previousId)?.diskToken ?? prior.token;
  try {
    const data = localStorage.getItem(prefix() + previousId);
    if (data && JSON.parse(data).token !== expected) {
      next = { ...next, localId: uniqueId() };
      expected = next.token;
    }
    localStorage.setItem(prefix() + next.localId, JSON.stringify(next));
    unsaved().delete(previousId);
  } catch {
    unsaved().delete(previousId);
    unsaved().set(next.localId, { draft: next, diskToken: expected });
  }
  return next;
}
export function dropCourse(draft: CourseDraft) {
  const entry = unsaved().get(draft.localId);
  if (entry && entry.draft.token !== draft.token) return;
  if (entry) unsaved().delete(draft.localId);
  const key = prefix() + draft.localId,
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
  // The arrows exchange adjacent visible rows. Filtered-out items keep their positions.
  [result[from], result[to]] = [result[to], result[from]];
  return result;
}
