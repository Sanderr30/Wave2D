import { useState, useRef, useEffect, type ReactNode } from "react";
import type { Meta } from "./deck";
import { slidesAPI } from "./storage";

// Keep the original cards stationary while the server is loading. Even on
// slow networks a new publication cannot move a link under a student's finger.
export function CourseIndex({
  practice = false,
  skip = false,
  children,
}: {
  practice?: boolean;
  skip?: boolean;
  children: ReactNode;
}) {
  const [items, set] = useState<Meta[]>([]);
  const target = useRef<HTMLElement>(null);
  useEffect(() => {
    if (skip) return;
    let live = true;
    void slidesAPI<Meta[]>("public")
      .then((list) => {
        if (live && Array.isArray(list)) set(list);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [skip]);
  const list = skip ? [] : items.filter((m) => !practice || m.questions > 0);
  const heading = practice ? "Задания преподавателя" : "Лекции преподавателя";
  const jump = () => {
    target.current?.focus({ preventScroll: true });
    target.current?.scrollIntoView({ block: "start" });
  };
  return (
    <>
      <div className="index-top">
        <p className="eyebrow">
          {practice ? "САМОПРОВЕРКА" : "ПРОГРАММА КУРСА"}
        </p>
        {list.length > 0 && (
          <button type="button" aria-controls="published-decks" onClick={jump}>
            От преподавателя <span aria-hidden="true">↓</span>
          </button>
        )}
      </div>
      {children}
      {list.length > 0 && (
        <section
          id="published-decks"
          className="published-decks"
          aria-label={heading}
          ref={target}
          tabIndex={-1}
        >
          <h2>{heading}</h2>
          <div className="practice-grid">
            {list.map((m) => (
              <a
                href={"#deck/" + m.id + (practice ? "/questions" : "")}
                key={m.id}
                className="practice-card"
              >
                <h3>{m.title}</h3>
                <span>
                  {!practice && "Слайдов " + m.count + " · "}Вопросов{" "}
                  {m.questions}
                </span>
              </a>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
