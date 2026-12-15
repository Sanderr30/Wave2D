import { useEffect, useMemo, useState } from "react";
import {
  allCourses,
  fromCourse,
  fromLecture,
  itemHref,
  itemKey,
  withCourse,
  type Course,
} from "./courses";
import { slidesAPI } from "./storage";
export function usePublic<T>(route?: string, refresh: number | string = 0) {
  const key = JSON.stringify([route, refresh]);
  const [state, set] = useState<{ key?: string; data?: T; error?: string }>({});
  useEffect(() => {
    let live = true;
    set({ key });
    if (!route) return;
    slidesAPI<T>(route)
      .then((data) => {
        if (live) set({ key, data });
      })
      .catch((e) => {
        if (live) set({ key, error: e.message });
      });
    return () => {
      live = false;
    };
  }, [route, key]);
  return state.key === key ? state : {};
}

export function useProgram(courseId?: string) {
  const { data, error } = usePublic<Course[]>(courseId ? "courses" : undefined);
  const program = useMemo(
    () =>
      courseId && (data || error)
        ? allCourses(data).find((c) => c.id === courseId)
        : undefined,
    [courseId, data, error],
  );
  return { program, error };
}

// An experiment may belong to a program that doesn't include its built-in quiz.
// Do not send students into an unrelated course through the toolbar.
export function useExperimentLinks(id: string, lesson?: number) {
  const course = id ? fromCourse() : undefined;
  const target = id ? fromLecture() : undefined;
  const { program } = useProgram(course);
  return useMemo(() => {
    if (!id) return {};
    const key = "practice/" + id;
    const test =
      !course || program?.items.some((i) => itemKey(i) === key)
        ? withCourse("#" + key, course)
        : undefined;
    const related = program?.items.filter((i) => i.tests?.includes(key)) ?? [];
    const origin = related.find((i) => itemKey(i) === target);
    const lecture = origin ?? (related.length === 1 ? related[0] : undefined);
    const explanation = lecture
      ? itemHref(lecture, course)
      : lesson &&
          (!course ||
            program?.items.some((i) => itemKey(i) === "lecture/" + lesson))
        ? withCourse("#lecture/" + lesson, course)
        : undefined;
    return { test, explanation };
  }, [course, target, program, id, lesson]);
}
