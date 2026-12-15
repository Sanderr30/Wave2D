import { Feedback } from "../Notices";
import { useState } from "react";
import { matchTerms } from "../course";
import { questionCount } from "./CourseArt";
import { itemKey, sectionOf, type Item, type Resource } from "./courses";
import { Modal } from "./Visuals";

export function LectureTestsDialog({
  lecture,
  resources,
  included,
  apply,
  close,
}: {
  lecture: Item;
  resources: Map<string, Resource>;
  included: Set<string>;
  apply: (tests: Resource[]) => void;
  close: () => void;
}) {
  const [query, search] = useState("");
  const [keys, select] = useState(lecture.tests ?? []);
  const matches = matchTerms(query);
  const tests = [...resources.values()].filter((r) => sectionOf(r) === "tests");
  const pool = new Map(tests.map((r) => [itemKey(r), r]));
  const selected = keys
    .map((k) => pool.get(k))
    .filter((r): r is Resource => !!r);
  // Keep the list still while checking boxes, even under a search filter.
  const order = new Set([
    ...(lecture.tests ?? []),
    ...included,
    ...pool.keys(),
  ]);
  const rows = [...order]
    .map((k) => pool.get(k))
    .filter((r): r is Resource => !!r && matches(r.title));
  const size =
    included.size + selected.filter((r) => !included.has(itemKey(r))).length;
  const detached = lecture.tests?.some(
    (k) => !keys.includes(k) || !pool.has(k),
  );
  return (
    <Modal title="Тесты к лекции" close={close}>
      <div className="lecture-test-picker">
        <p>{resources.get(itemKey(lecture))?.title}</p>
        <input
          type="search"
          className="studio-input"
          aria-label="Поиск тестов"
          placeholder="Поиск тестов"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <div className="assignment-options">
          {rows.map((r) => {
            const k = itemKey(r);
            const checked = keys.includes(k);
            return (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...keys, k]
                        : keys.filter((key) => key !== k),
                    )
                  }
                />
                <span>
                  {r.title}
                  <small>
                    {questionCount(r.questions ?? r.count)} ·{" "}
                    {included.has(k)
                      ? "В курсе"
                      : checked
                        ? "Добавится в курс"
                        : r.kind === "practice"
                          ? "Встроенный тест"
                          : "Из библиотеки"}
                    {r.kind === "deck" && r.updated && (
                      <time dateTime={new Date(r.updated).toISOString()}>
                        {" "}
                        ·{" "}
                        {new Date(r.updated).toLocaleString("ru-RU", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </time>
                    )}
                    {!r.available && " · Черновик"}
                  </small>
                </span>
              </label>
            );
          })}
          {!rows.length && <p role="status">Тесты не найдены</p>}
        </div>
        {size > 100 ? (
          <Feedback
            message={
              "В курсе может быть до 100 материалов. Уберите ещё " +
              (size - 100) +
              "."
            }
          />
        ) : (
          detached && <p role="status">Отвязанные тесты останутся в курсе.</p>
        )}
        <div className="assignment-actions">
          <button type="button" className="studio-btn" onClick={close}>
            Отмена
          </button>
          <button
            type="button"
            disabled={size > 100}
            className="studio-btn primary"
            onClick={() => apply(selected)}
          >
            Применить · {selected.length}
          </button>
        </div>
      </div>
    </Modal>
  );
}
