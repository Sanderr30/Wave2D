import { uniqueId } from "../id";
import { allCourses, localCourses, type Course, type Item } from "./courses";
import { slidesAPI, SlideError } from "./storage";

// A one-click action must never publish an unrelated course draft.
export function hasCourseChanges(c: Course) {
  return (
    c.damaged ||
    c.published !== c.revision ||
    localCourses().drafts.some((local) => local.id === c.id)
  );
}
export async function publishItems(course: Course, items: Item[]) {
  if (hasCourseChanges(course))
    throw Error("В курсе есть черновик. Откройте состав курса.");
  const mutation = uniqueId();
  const path = "editor-courses/" + course.id;
  let saved: Course;
  try {
    saved = await slidesAPI<Course>(
      path,
      {
        base: course.revision,
        mode: "publish",
        title: course.title,
        items,
        mutation,
      },
      "PUT",
    );
  } catch (e) {
    if (!(e instanceof SlideError) || e.status !== 0) throw e;
    const receipt = await slidesAPI<Course>(path).catch(() => undefined);
    if (receipt?.mutation !== mutation) throw e;
    saved = receipt;
  }
  if (
    saved.mutation !== mutation ||
    saved.revision !== course.revision + (saved.unchanged ? 0 : 1) ||
    saved.published !== saved.revision
  )
    throw Error("Сервер не подтвердил изменения курса.");
  return saved;
}

export async function attachPublished(courseId: string, deckId: string) {
  const courses = await slidesAPI<Course[]>("editor-courses");
  const course = allCourses(courses).find((c) => c.id === courseId);
  if (!course) throw Error("Курс не найден.");
  const item = course.items.find((i) => i.kind === "deck" && i.id === deckId);
  if (item)
    return item.hidden
      ? "Материал скрыт в курсе"
      : hasCourseChanges(course)
        ? "Проверьте черновик курса"
        : "Публикация обновлена";
  await publishItems(course, [...course.items, { kind: "deck", id: deckId }]);
  return "Добавлено в курс «" + course.title + "»";
}
