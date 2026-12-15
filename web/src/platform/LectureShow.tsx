import { AccountContext } from "./HostTools";
import { useMemo, useContext } from "react";
import { builtInDeck } from "./slides/templates";
import { validId } from "./slides/deck";
import { courseHref } from "./slides/courses";
import { Show } from "./slides/Show";

export function LectureShow({ id, step }: { id: string; step: number }) {
  const { canPresent } = useContext(AccountContext);
  const original = useMemo(() => builtInDeck(id), [id]);
  const slides = useMemo(
    () =>
      original?.slides.filter(
        (s) => canPresent || !s.visual?.includes("/audience/"),
      ) ?? [],
    [original, canPresent],
  );
  if (!original || !slides.length)
    return (
      <div className="studio-loading">
        <h1>Лекция не найдена</h1>
        <a href="#course">К курсам</a>
      </div>
    );
  // Preserve existing slide bookmarks even when student views omit QR steps.
  const positions = slides.map((s) => original.slides.indexOf(s));
  const target = Number.isFinite(step) ? Math.floor(step) : 0;
  const next = positions.findIndex((p) => p >= target);
  const current = next < 0 ? slides.length - 1 : next;
  const deck = { ...original, slides };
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
      source={{ id: "lecture-" + id, revision: 0 }}
      initial={current}
      close={() => {
        location.hash = back;
      }}
      exitLabel="К плану"
      navigation={{
        go: (i) => {
          location.hash = "#show/" + id + "/" + positions[i] + context;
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
