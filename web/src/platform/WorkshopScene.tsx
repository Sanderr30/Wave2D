import { DetailViewer } from "./DetailViewer";
import { Mark } from "./Mark";
import { AccountContext } from "./HostTools";
import { notify } from "./Notices";
import { courseHref, fromCourse } from "./slides/courses";
import { useExperimentLinks } from "./slides/publicData";
import { ActionMenu } from "./Popup";
import { copyText } from "./CopyLink";
import { AssistantPanel } from "./AssistantPanel";
import { workshopContext } from "./assistantContext";
import {
  Fragment,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { MathBlock } from "./MathBlock";
import { PhysicsDrawing } from "./PhysicsDrawing";
import { useSceneClock } from "./useSceneClock";
import { download } from "./storage";
import { workshopReading, workshopCsv } from "./workshopData";
import {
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
  const { publicURL } = useContext(AccountContext);
  const [expanded, expand] = useState(false);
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
    [link, setLink] = useState<URL>(),
    address = useRef<HTMLInputElement>(null),
    [mobileTab, setMobileTab] = useState("scene");
  useLayoutEffect(() => {
    if (!link) return;
    address.current?.focus();
    address.current?.select();
  }, [link]);
  useEffect(() => {
    setLink(undefined);
  }, [p, source, inserted]);
  const changeParameter = (key: string, value: number) => {
    setP((old) => ({ ...old, [key]: value }));
    clock.setTime(0);
    setInitial(0);
  };
  const reading = workshopReading(id, p, clock.time, source, inserted, initial);
  const links = useExperimentLinks(presentation ? "" : id, w.lesson);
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
  const share = async (button: HTMLButtonElement) => {
    const url = new URL(publicURL || location.href);
    url.search = "";
    url.hash = `sandbox/${id}?settings=${encodeURIComponent(JSON.stringify({ ...p, $source: source, $inserted: inserted }))}`;
    if (await copyText(button, url.href)) {
      setLink(undefined);
      notify("Ссылка на начальные настройки скопирована.");
    } else {
      setLink(url);
      notify("Скопируйте выделенную ссылку вручную.");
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
    notify(result.description);
  };
  const drawing = (
    <PhysicsDrawing
      kind={id}
      t={clock.time}
      p={p}
      source={source}
      inserted={inserted}
      initial={initial}
      label={w.description}
    />
  );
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
          <Mark name={clock.running ? "pause" : "play"} />
          <span>{clock.running ? "Пауза" : "Запустить"}</span>
        </button>
        <button className="button" onClick={reset}>
          <Mark name="reset" />
          <span>Сбросить</span>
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
          <button
            type="button"
            className="workshop-zoom"
            aria-label="Увеличить схему"
            aria-haspopup="dialog"
            onClick={() => expand(true)}
          >
            <Mark name="magnify" />
          </button>
          {expanded ? (
            <>
              <div className="physics-drawing" aria-hidden="true" />
              <DetailViewer
                caption={w.title}
                close={() => expand(false)}
                enlarged={
                  window.innerWidth < 560 &&
                  window.innerWidth < window.innerHeight
                }
                controls={
                  <button
                    type="button"
                    className="viewer-motion"
                    aria-label={clock.running ? "Пауза" : "Запустить"}
                    onClick={() => clock.setRunning((v) => !v)}
                  >
                    <Mark name={clock.running ? "pause" : "play"} />
                  </button>
                }
              >
                {drawing}
              </DetailViewer>
            </>
          ) : (
            drawing
          )}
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
          {!presentation && <h3>Параметры</h3>}
          {w.controls.map((c) => (
            <Fragment key={c.key}>
              <label className="parameter">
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
                  disabled={
                    id === "polarizers" && !inserted && c.key === "middle"
                  }
                  aria-label={c.label}
                  type="range"
                  min={c.min}
                  max={c.max}
                  step={c.step}
                  value={p[c.key]}
                  onChange={(e) =>
                    changeParameter(c.key, e.target.valueAsNumber)
                  }
                />
              </label>
              {id === "polarizers" && c.key === "middle" && (
                <div
                  className="polar-angles"
                  role="group"
                  aria-label="Угол среднего фильтра"
                >
                  {[0, 30, 45, 60, 90].map((angle) => (
                    <button
                      type="button"
                      key={angle}
                      disabled={!inserted}
                      aria-pressed={inserted && p.middle === angle}
                      onClick={() => changeParameter("middle", angle)}
                    >
                      {angle}°
                    </button>
                  ))}
                </div>
              )}
            </Fragment>
          ))}
          <MathBlock
            value={
              id === "polarizers" && !inserted
                ? String.raw`\frac I{I_0}=\frac12\cos^2\beta`
                : w.formula
            }
          />
          {presentation && id !== "polarizers" && (
            <p className="workshop-hint">{w.description}</p>
          )}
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
                  ? "За секунду показа проходит 0,12 единицы времени модели."
                  : id === "induction"
                    ? "На математически резкой границе производная потока меняется скачком. После прохода показ повторяется."
                    : id === "selector"
                      ? "Каждые четыре секунды выпускается новая частица с теми же начальными условиями."
                      : ""}
            </p>
          </details>
          <div className="action-toolbar workshop-export">
            {links.test && (
              <a className="button" href={links.test}>
                Пройти тест
              </a>
            )}
            <AssistantPanel
              onCapture={() => clock.setRunning(false)}
              getContext={() =>
                workshopContext(id, p, clock.time, source, inserted, initial)
              }
            />
            <ActionMenu label="Поделиться">
              <button
                className="button"
                onClick={(event) => void share(event.currentTarget)}
              >
                Ссылка на настройки
              </button>
              <button className="button" onClick={exportCsv}>
                Скачать CSV
              </button>
            </ActionMenu>
            {links.explanation && (
              <a className="button" href={links.explanation}>
                К объяснению
              </a>
            )}
          </div>
          {link && (
            <input
              className="search-field"
              aria-label="Ссылка на опыт"
              readOnly
              ref={address}
              onFocus={(event) => event.currentTarget.select()}
              value={link.href}
            />
          )}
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
  return (
    <div className="empty-state">
      <h1>Опыт не найден</h1>
      <a href="#sandbox">Все опыты</a>
    </div>
  );
}
