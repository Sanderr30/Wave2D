import { useMemo } from "react";
import { builtInDeck } from "./slides/templates";
import { validId } from "./slides/deck";
import { courseHref } from "./slides/courses";
import { Show } from "./slides/Show";

export function LectureShow({ id, step }: { id: string; step: number }) {
  const deck = useMemo(() => builtInDeck(id), [id]);
  if (!deck)
    return (
      <div className="studio-loading">
        <h1>Лекция не найдена</h1>
        <a href="#course">К курсам</a>
      </div>
    );
  const current = Math.max(
    0,
    Math.min(
      deck.slides.length - 1,
      Number.isFinite(step) ? Math.floor(step) : 0,
    ),
  );
  const from = new URLSearchParams(location.hash.split("?")[1]).get("course");
  const context = from && validId.test(from) ? "?course=" + from : "";
  const back =
    (id.startsWith("atomic-")
      ? "#materials/" + id.slice(7)
      : "#lecture/" + id) + context;
  const end = context
    ? courseHref(from!)
    : id.startsWith("atomic-")
      ? "#program"
      : "#topics";
  return (
    <Show
      deck={deck}
      initial={current}
      close={() => {
        location.hash = back;
      }}
      exitLabel="К плану"
      navigation={{
        go: (i) => {
          location.hash = "#show/" + id + "/" + i + context;
        },
        after: (
          <a className="studio-btn" href={end}>
            К курсу
          </a>
        ),
      }}
    />
  );
}
