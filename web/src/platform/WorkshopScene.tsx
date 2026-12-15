import { courseHref, fromCourse, withCourse } from "./slides/courses";
import { ActionMenu } from "./Popup";
import { AssistantPanel } from "./AssistantPanel";
import { workshopContext } from "./assistantContext";
import { useEffect, useState } from "react";
import { MathBlock } from "./MathBlock";
import { PhysicsDrawing } from "./PhysicsDrawing";
import { useSceneClock } from "./useSceneClock";
import { download } from "./storage";
import { workshopReading, workshopCsv } from "./workshopData";
import {
  workshops,
  workshopById,
  workshopDefaults,
  workshopParameters,
  rlAt,
  type WorkshopId,
} from "./workshops";
export function WorkshopScene({
  id,
  initial: input,
  presentation = false,
}: {
  id: WorkshopId;
  initial?: unknown;
  presentation?: boolean;
}) {
  const w = workshopById(id)!,
    [p, setP] = useState(() => workshopParameters(w, input)),
    clock = useSceneClock(false),
    [source, setSource] = useState(
      () => (input as { $source?: unknown } | null)?.$source !== false,
    ),
    [inserted, setInserted] = useState(
      () => (input as { $inserted?: unknown } | null)?.$inserted !== false,
    ),
    [initial, setInitial] = useState(0),
    [message, setMessage] = useState(""),
    [link, setLink] = useState(""),
    [mobileTab, setMobileTab] = useState("scene");
  const reading = workshopReading(id, p, clock.time, source, inserted, initial);
  const reset = () => {
    clock.setTime(0);
    clock.setRunning(false);
    setInitial(0);
    setSource(true);
    setP(workshopDefaults(w));
    setInserted(true);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement)?.closest("input,select,textarea,button,a") ||
        document.querySelector("dialog[open]") ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        clock.setRunning((v) => !v);
      }
      if (e.code === "KeyR") reset();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [id]);
  const share = async () => {
    const url = new URL(location.href);
    url.search = "";
    url.hash = `sandbox/${id}?settings=${encodeURIComponent(JSON.stringify({ ...p, $source: source, $inserted: inserted }))}`;
    setLink(url.href);
    try {
      await navigator.clipboard.writeText(url.href);
      setMessage("Ссылка на начальные настройки скопирована.");
    } catch {
      setMessage("Скопируйте ссылку ниже.");
    }
  };
  const exportCsv = () => {
    const result = workshopCsv(id, p, {
      source,
      inserted,
      initial,
      time: clock.time,
    });
    download(`${id}.csv`, result.csv, "text/csv;charset=utf-8");
    setMessage(result.description);
  };
  return (
    <section
      ref={clock.root}
      className={`workshop ${presentation ? "workshop-present" : ""} mobile-${mobileTab}`}
      aria-label={w.title}
    >
      <div className="workshop-toolbar">
        <button
          className="button primary"
          onClick={() => clock.setRunning((v) => !v)}
        >
          {clock.running ? "Пауза" : "Запустить"}
        </button>
        <button className="button" onClick={reset}>
          Сбросить
        </button>
        {id === "rl" && (
          <button
            className="button"
            onClick={() => {
              setInitial(
                rlAt(initial, source, p.r, p.l, clock.time * 0.05).current,
              );
              clock.setTime(0);
              setSource((v) => !v);
              clock.setRunning(true);
            }}
          >
            {source ? "Отключить источник" : "Подключить источник"}
          </button>
        )}
        {id === "polarizers" && (
          <button
            className="button"
            aria-pressed={inserted}
            onClick={() => setInserted((v) => !v)}
          >
            {inserted ? "Убрать средний фильтр" : "Вставить средний фильтр"}
          </button>
        )}
        <div className="workshop-mobile-tabs">
          <button
            className="button"
            aria-pressed={mobileTab === "scene"}
            onClick={() => setMobileTab("scene")}
          >
            Опыт
          </button>
          <button
            className="button"
            aria-pressed={mobileTab === "settings"}
            onClick={() => setMobileTab("settings")}
          >
            Параметры
          </button>
        </div>
      </div>
      <div className="workshop-body">
        <div className="workshop-stage">
          <PhysicsDrawing
            kind={id}
            t={clock.time}
            p={p}
            source={source}
            inserted={inserted}
            initial={initial}
            label={w.description}
          />
          <div className="workshop-readings">
            {reading.map(([label, value, unit]) => (
              <span key={label}>
                {label}
                <strong>
                  {value.toLocaleString("ru-RU", { maximumFractionDigits: 3 })}{" "}
                  {unit}
                </strong>
              </span>
            ))}
          </div>
        </div>
        <aside className="workshop-settings">
          {w.controls.map((c) => (
            <label className="parameter" key={c.key}>
              <span>
                {c.label}
                <output>
                  {p[c.key].toLocaleString("ru-RU", {
                    maximumFractionDigits: 2,
                  })}{" "}
                  {c.unit}
                </output>
              </span>
              <input
                aria-label={c.label}
                type="range"
                min={c.min}
                max={c.max}
                step={c.step}
                value={p[c.key]}
                onChange={(e) => {
                  setP((old) => ({ ...old, [c.key]: Number(e.target.value) }));
                  clock.setTime(0);
                  setInitial(0);
                }}
              />
            </label>
          ))}
          <MathBlock
            value={
              id === "polarizers" && !inserted
                ? String.raw`\frac I{I_0}=\frac12\cos^2\beta`
                : w.formula
            }
          />
          {presentation && <p className="workshop-hint">{w.description}</p>}
        </aside>
      </div>
      {!presentation && (
        <>
          <details className="workshop-limits">
            <summary>Условия и границы модели</summary>
            <p>{w.limits}</p>
            <p>
              {id === "rl"
                ? "Время показано в замедлении 20:1. При переключении источника ток сохраняется; изменение R или L начинает опыт из нулевого тока."
                : id === "superposition"
                  ? "Время модели течёт в 0,12 раза медленнее времени анимации."
                  : id === "induction"
                    ? "На математически резкой границе производная потока меняется скачком. После прохода показ повторяется."
                    : id === "selector"
                      ? "Каждые четыре секунды выпускается новая частица с теми же начальными условиями."
                      : ""}
            </p>
          </details>
          <div className="action-toolbar workshop-export">
            <a className="button" href={withCourse("#practice/" + id)}>
              Пройти тест
            </a>
            <AssistantPanel
              onCapture={() => clock.setRunning(false)}
              getContext={() =>
                workshopContext(id, p, clock.time, source, inserted, initial)
              }
            />
            <ActionMenu label="Поделиться">
              <button className="button" onClick={() => void share()}>
                Ссылка на настройки
              </button>
              <button className="button" onClick={exportCsv}>
                Скачать CSV
              </button>
            </ActionMenu>
            <a className="button" href={withCourse("#lecture/" + w.lesson)}>
              К объяснению
            </a>
          </div>
          {link && (
            <input
              className="search-field"
              aria-label="Ссылка на опыт"
              readOnly
              value={link}
            />
          )}
          <p role="status">{message}</p>
        </>
      )}
    </section>
  );
}
export function Sandbox({ id, query }: { id?: string; query: string }) {
  const w = id ? workshopById(id) : undefined;
  if (w) {
    let input: unknown;
    try {
      input = JSON.parse(new URLSearchParams(query).get("settings") ?? "null");
    } catch {
      input = null;
    }
    return (
      <>
        <div className="page-eyebrow">
          <a
            href={
              fromCourse()
                ? courseHref(fromCourse()!, "experiments")
                : "#sandbox"
            }
          >
            {fromCourse() ? "К опытам курса" : "Опыты"}
          </a>
          <span>/</span>
          <span>{w.category}</span>
        </div>
        <h1>{w.title}</h1>
        <p className="page-description">{w.description}</p>
        <WorkshopScene key={`${id}/${query}`} id={w.id} initial={input} />
      </>
    );
  }
  if (id)
    return (
      <div className="empty-state">
        <h1>Опыт не найден</h1>
        <a href="#sandbox">Открыть песочницы</a>
      </div>
    );
  return (
    <>
      <div className="eyebrow purple">СОБЕРИТЕ СВОЙ ОПЫТ</div>
      <h1>Песочницы по физике</h1>
      <p className="page-description">
        Магнитное поле, пружины, свет и квантовые состояния. Выберите установку,
        предположите результат и проверьте его.
      </p>
      <div className="sandbox-grid">
        {workshops.map((w) => (
          <a href={`#sandbox/${w.id}`} className="sandbox-card" key={w.id}>
            <div className="sandbox-preview">
              <PhysicsDrawing
                kind={w.id}
                p={workshopDefaults(w)}
                t={w.id === "rl" ? 1 : w.id === "induction" ? 1 : 2}
                label={w.title}
              />
            </div>
            <span className="topic-label">{w.category}</span>
            <h2>{w.title}</h2>
            <p>{w.description}</p>
            <span className="sandbox-open">Открыть опыт</span>
          </a>
        ))}
        <a href="#sandbox/quantum" className="sandbox-card">
          <div className="sandbox-preview">
            <PhysicsDrawing
              kind="tunnel"
              label="Волновой пакет и потенциальный барьер"
            />
          </div>
          <span className="topic-label">Квантовая физика · 2D / 3D</span>
          <h2>Нарисуйте потенциал</h2>
          <p>
            Барьер, две щели или своё препятствие. Численный расчёт с
            сохранением состояния.
          </p>
          <span className="sandbox-open">Открыть опыт</span>
        </a>
      </div>
    </>
  );
}
