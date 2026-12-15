import { Mark } from "../Mark";
import { experimentById } from "../models";
import { itemHref, itemKey, sectionOf, type Resource } from "./courses";
import { questionCount } from "./CourseArt";
import { Curve } from "./Visuals";

export function MaterialList({
  items,
  from,
  lecture,
  completed = [],
  tests = false,
}: {
  items: Resource[];
  from?: string;
  lecture?: string;
  completed?: number[];
  tests?: boolean;
}) {
  return (
    <ol
      className={
        "course-materials" +
        ((tests && !lecture) || items.length > 8 ? " two-cols" : "")
      }
    >
      {items.map((r, i) => {
        const section = tests ? "tests" : sectionOf(r);
        const model = r.kind === "lab" ? experimentById(r.id) : undefined;
        const done = r.kind === "lecture" && completed.includes(Number(r.id));
        return (
          <li key={itemKey(r)}>
            <a
              className={"material-row " + section}
              href={itemHref(r, from, tests, lecture)}
            >
              {section === "lectures" ? (
                <span className="material-number">
                  {String(i + 1).padStart(2, "0")}
                </span>
              ) : (
                <span className="material-symbol">
                  {model ? (
                    <Curve model={model} />
                  ) : (
                    <Mark name={section === "tests" ? "check" : "lab"} />
                  )}
                </span>
              )}
              <span className="material-name">
                {r.title}
                {section === "tests" && (
                  <small>{questionCount(r.questions ?? r.count)}</small>
                )}
              </span>
              {done && (
                <span className="material-done" aria-label="Изучено">
                  <Mark name="check" />
                </span>
              )}
              <Mark name="chevron" />
            </a>
          </li>
        );
      })}
    </ol>
  );
}
