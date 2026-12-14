import { LecturePoll } from "./LecturePoll";
import { useMemo } from "react";
import { course } from "./course";
import { lectureDeck } from "./slides/templates";
import { validId } from "./slides/deck";
import { Show } from "./slides/Show";

export function LectureShow({
  id,
  step,
  poll = false,
}: {
  id: number;
  step: number;
  poll?: boolean;
}) {
  const lesson = course.find((l) => l.id === id);
  const deck = useMemo(
    () => (lesson ? lectureDeck(lesson.id) : null),
    [lesson],
  );
  if (!deck)
    return (
      <div className="studio-loading">
        <h1>Лекция не найдена</h1>
        <a href="#course">Открыть курс</a>
      </div>
    );
  const current = Math.max(
    0,
    Math.min(
      deck.slides.length - 1,
      Number.isFinite(step) ? Math.floor(step) : 0,
    ),
  );
  const params = new URLSearchParams(location.hash.split("?")[1]);
  const from = params.get("course");
  const back =
    from && validId.test(from)
      ? "#course/" + from
      : params.has("library")
        ? "#presentations"
        : "#lecture/" + id;
  const query = new URLSearchParams();
  if (poll) query.set("poll", "1");
  if (from && validId.test(from)) query.set("course", from);
  else if (params.has("library")) query.set("library", "1");
  const route = (n: number, i: number) =>
    "#show/" + n + "/" + i + (query.size ? "?" + query : "");
  const advance = !from && course.some((l) => l.id === id + 1);
  return (
    <Show
      deck={deck}
      initial={current}
      close={() => {
        location.hash = back;
      }}
      exitLabel={
        from ? "К курсу" : params.has("library") ? "Презентации" : "К лекции"
      }
      navigation={{
        go: (i) => {
          location.hash = route(id, i);
        },
        header: poll ? <LecturePoll id={id} /> : null,
        after: (
          <a
            className="studio-btn"
            href={advance ? route(id + 1, 0) : from ? back : "#presentations"}
          >
            {advance ? "Следующая лекция" : from ? "К курсу" : "Презентации"}
          </a>
        ),
      }}
    />
  );
}
