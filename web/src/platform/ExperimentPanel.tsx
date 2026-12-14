import { AssistantPanel } from "./AssistantPanel";
import { graphContext } from "./assistantContext";
import { MathBlock } from "./MathBlock";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  defaults,
  readings,
  sampleExperiment,
  springState,
  sanitizeParameters,
  type Experiment,
  type Parameters,
} from "./models";
import {
  csv,
  download,
  loadRuns,
  makeRun,
  parseRun,
  saveRuns,
  type Run,
} from "./storage";
import { MiniScene, number, Plot } from "./Plot";
export function ExperimentPanel({
  experiment: e,
  initial,
  compact = false,
  presentation = false,
}: {
  experiment: Experiment;
  initial?: Run;
  compact?: boolean;
  presentation?: boolean;
}) {
  const [parameters, setParameters] = useState<Parameters>(
    () => initial?.parameters ?? defaults(e),
  );
  const [evolving, setEvolving] = useState(
    () =>
      presentation &&
      e.controls.some((c) => c.key === "time") &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [cursor, setCursor] = useState(0),
    [running, setRunning] = useState(false),
    [message, setMessage] = useState(""),
    [runs, setRuns] = useState(loadRuns),
    [compare, setCompare] = useState(""),
    [table, setTable] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const data = useMemo(() => sampleExperiment(e, parameters), [e, parameters]);
  const point =
      data[Math.min(data.length - 1, Math.round(cursor * (data.length - 1)))],
    modelRuns = runs.filter((r) => r.experiment === e.id),
    comparison = modelRuns.find((r) => r.id === compare);
  const spring =
    e.id === "oscillator" ? springState(point[0], parameters) : null;
  const curvesMatch =
    comparison &&
    data.length === comparison.data.length &&
    data.every(
      ([x, y], i) => x === comparison.data[i][0] && y === comparison.data[i][1],
    );
  const changedControls = comparison
    ? e.controls.filter(
        (control) =>
          parameters[control.key] !== comparison.parameters[control.key],
      )
    : [];
  useEffect(() => {
    setParameters(initial?.parameters ?? defaults(e));
    setCursor(0);
    setRunning(false);
    setCompare("");
    setMessage("");
  }, [e, initial]);
  useEffect(() => {
    if (!running) return;
    let previous = performance.now(),
      frame = 0;
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - previous) / 1000));
      previous = now;
      setCursor((v) => Math.min(1, v + dt / 10));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);
  useEffect(() => {
    if (cursor >= 1) setRunning(false);
  }, [cursor]);
  useEffect(() => {
    if (!evolving) return;
    const control = e.controls.find((c) => c.key === "time");
    if (!control) return;
    let raf = 0,
      previous = performance.now();
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - previous) / 1000));
      previous = now;
      setParameters((p) => ({
        ...p,
        time: (p.time + (dt * control.max) / 8) % control.max,
      }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [e, evolving]);
  useEffect(() => {
    if (!presentation) return;
    const key = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLButtonElement ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      if (event.code === "Space") {
        event.preventDefault();
        if (e.controls.some((c) => c.key === "time")) setEvolving((v) => !v);
        else {
          if (cursor >= 1) setCursor(0);
          setRunning((v) => !v);
        }
      }
      if (event.code === "KeyR") {
        setParameters(defaults(e));
        setCursor(0);
        setRunning(false);
        setEvolving(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [e, presentation, cursor]);
  const change = (key: string, value: number) => {
    setEvolving(false);
    setRunning(false);
    setParameters((p) => ({ ...p, [key]: value }));
    setMessage("");
  };
  const save = () => {
    try {
      const run = makeRun(
        e.id,
        parameters,
        `${e.title} · ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`,
      );
      const next = [run, ...loadRuns()].slice(0, 20);
      saveRuns(next);
      setRuns(next);
      setMessage("Запуск сохранён. Выберите его над графиком для сравнения.");
    } catch (err) {
      setMessage((err as Error).message);
    }
  };
  const importFile = async (file: File) => {
    try {
      if (file.size > 2_000_000) throw new Error("Файл больше 2 МБ.");
      const run = parseRun(await file.text());
      if (run.experiment !== e.id)
        throw new Error(
          "Это другая модель. Импортируйте файл через раздел «Сохранённое».",
        );
      setParameters(run.parameters);
      setEvolving(false);
      setRunning(false);
      setCursor(0);
      setMessage("Параметры восстановлены.");
    } catch (err) {
      setMessage((err as Error).message);
    }
  };
  return (
    <section
      className={`experiment-panel ${presentation ? "in-presentation" : ""} ${compact ? "compact" : ""}`}
      aria-label={e.title}
    >
      <div className="experiment-visual">
        <div className="panel-heading">
          <span className="eyebrow">РАСЧЁТНАЯ МОДЕЛЬ</span>
          <span className="model-chip">{e.category}</span>
        </div>
        <MiniScene experiment={e} parameters={parameters} point={point} />
        {!compact && modelRuns.length > 0 && (
          <label className="compare-control">
            Сравнить с запуском
            <select
              value={compare}
              onChange={(event) => setCompare(event.target.value)}
            >
              <option value="">Без сравнения</option>
              {modelRuns.map((run) => (
                <option key={run.id} value={run.id}>
                  {run.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {comparison && (
          <div className="comparison-summary" role="status">
            <p className="comparison-key">
              <span>Текущий расчёт</span>
              <span>Сохранённый запуск</span>
            </p>
            {curvesMatch && <p>Кривые совпадают на графике.</p>}
            {changedControls.length > 0 && (
              <ul aria-label="Изменённые параметры">
                {changedControls.map((control) => (
                  <li key={control.key}>
                    {control.label}
                    {control.unit ? ` (${control.unit})` : ""}:{" "}
                    {number(comparison.parameters[control.key])} →{" "}
                    {number(parameters[control.key])}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <Plot
          data={data}
          comparison={comparison?.data}
          experiment={e}
          parameters={parameters}
          cursor={cursor}
          onSelect={
            presentation
              ? undefined
              : (position) => {
                  setCursor(position);
                  setRunning(false);
                  setEvolving(false);
                }
          }
        />
        <div className="plot-tools">
          {e.controls.some((c) => c.key === "time") && (
            <button
              className="button primary plot-time"
              onClick={() => setEvolving((v) => !v)}
            >
              {evolving ? "Остановить эволюцию" : "Изменять время"}
            </button>
          )}
          <button
            className="button plot-run"
            onClick={() => {
              if (cursor >= 1) setCursor(0);
              setRunning((v) => !v);
            }}
          >
            {running ? "Пауза" : "Пройти по графику"}
          </button>
          <button
            className="button ghost"
            onClick={() => {
              setEvolving(false);
              setRunning(false);
              setCursor(0);
              setParameters(defaults(e));
            }}
          >
            Сбросить
          </button>
          <span className="point-reading">
            {number(point[0])} {e.xUnit}
            <span>·</span>
            {number(point[1])} {e.yUnit}
          </span>
        </div>
        <label className="scan-control">
          <span>Положение маркера</span>
          <input
            aria-label="Положение маркера"
            type="range"
            min="0"
            max="1"
            step="0.001"
            value={cursor}
            onChange={(event) => {
              setRunning(false);
              setCursor(Number(event.target.value));
            }}
          />
        </label>
        <div className="model-readings">
          {spring && (
            <>
              <span>
                Скорость<strong>{number(spring.v)} м/с</strong>
              </span>
              <span>
                Кинетическая энергия<strong>{number(spring.kinetic)} Дж</strong>
              </span>
              <span>
                Потенциальная энергия
                <strong>{number(spring.potential)} Дж</strong>
              </span>
              <span>
                Полная энергия
                <strong>{number(spring.kinetic + spring.potential)} Дж</strong>
              </span>
            </>
          )}
          {readings(e, parameters).map(([label, value, unit]) => (
            <span key={label}>
              {label}
              <strong>
                {number(value)} {unit}
              </strong>
            </span>
          ))}
        </div>
        <p className="plot-explanation">
          {e.id === "coherent-oscillator"
            ? "Золотая линия отмечает центр пакета ⟨x⟩. Нажмите «Изменять время» и сравните ширину в центре и в точке поворота."
            : e.id === "quantum-oscillator"
              ? "Золотые линии отмечают точки V(x) = Eₙ. За ними плотность вероятности остаётся ненулевой. Число узлов равно n."
              : spring
                ? "Передвигайте маркер по времени. При β = 0 полная энергия сохраняется. При вязком трении её часть переходит в тепло."
                : "Маркер проходит по рассчитанной зависимости. Скорость его движения не задаёт физическое время эксперимента."}
        </p>
      </div>
      <aside className="experiment-settings">
        <div className="panel-heading">
          <h3>Параметры</h3>
          <span className="subtle">{e.controls.length}</span>
        </div>
        {e.controls.map((c) => (
          <label className="parameter" key={c.key}>
            <span>
              {c.label}
              <output>
                {number(parameters[c.key])} <small>{c.unit}</small>
              </output>
            </span>
            <input
              aria-label={c.label}
              type="range"
              min={c.min}
              max={c.max}
              step={c.step}
              value={parameters[c.key]}
              onChange={(event) => change(c.key, Number(event.target.value))}
            />
            <span className="range-ends">
              <span>{c.min}</span>
              <span>{c.max}</span>
            </span>
          </label>
        ))}
        <div className="presets">
          <p className="eyebrow">ГОТОВЫЕ НАСТРОЙКИ</p>
          {e.presets.map((p) => (
            <button
              key={p.title}
              className="preset"
              onClick={() => {
                setRunning(false);
                setCursor(0);
                setEvolving(false);
                setParameters(
                  sanitizeParameters(e, { ...parameters, ...p.values }),
                );
              }}
            >
              {p.title}
            </button>
          ))}
        </div>
        <MathBlock value={e.formula} />
        <details className="model-details" open={!compact}>
          <summary>Условия модели</summary>
          <p>{e.assumption}</p>
        </details>
      </aside>
      {!compact && (
        <div className="experiment-actions">
          <div className="action-toolbar">
            <button className="button primary" onClick={save}>
              Сохранить запуск
            </button>
            <AssistantPanel
              label="Объяснить график с ИИ"
              getContext={() => graphContext(e, parameters, data, cursor)}
              onCapture={() => {
                setRunning(false);
                setEvolving(false);
              }}
            />
            <details className="action-files">
              <summary className="button">Файлы</summary>
              <div className="action-file-list">
                <button
                  className="button"
                  onClick={() =>
                    download(
                      `${e.id}.csv`,
                      csv(makeRun(e.id, parameters)),
                      "text/csv;charset=utf-8",
                    )
                  }
                >
                  Скачать CSV
                </button>
                <button
                  className="button"
                  onClick={() =>
                    download(
                      `${e.id}.json`,
                      JSON.stringify(makeRun(e.id, parameters), null, 2),
                      "application/json",
                    )
                  }
                >
                  Файл эксперимента
                </button>
                <button
                  className="button ghost"
                  onClick={() => input.current?.click()}
                >
                  Загрузить файл
                </button>
              </div>
            </details>
            <input
              ref={input}
              hidden
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importFile(file);
                event.target.value = "";
              }}
            />
          </div>
          <p role="status" className="status-message">
            {message}
          </p>
          <button className="text-button" onClick={() => setTable((v) => !v)}>
            {table ? "Скрыть таблицу" : "Показать таблицу значений"}
          </button>
          {table && (
            <div className="data-table">
              <table>
                <caption>
                  Предпросмотр каждой {Math.ceil(data.length / 25)}-й точки. CSV
                  содержит все {data.length} точек.
                </caption>
                <thead>
                  <tr>
                    <th>
                      {e.xLabel}, {e.xUnit}
                    </th>
                    <th>
                      {e.yLabel}, {e.yUnit}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data
                    .filter((_, i) => i % Math.ceil(data.length / 25) === 0)
                    .map(([x, y]) => (
                      <tr key={x}>
                        <td>{number(x)}</td>
                        <td>{number(y)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
