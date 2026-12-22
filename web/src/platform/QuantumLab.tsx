import { Mark } from "./Mark";
import { Feedback } from "./Notices";
import { courseHref, fromCourse } from "./slides/courses";
import { useExperimentLinks } from "./slides/publicData";
import { ActionMenu } from "./Popup";
import { AssistantPanel } from "./AssistantPanel";
import { quantumContext } from "./assistantContext";
import { QuantumSurface } from "./QuantumSurface";
import { uniqueId } from "./id";
import { useEffect, useRef, useState } from "react";
import { config } from "../physics/doubleSlit";
import { download } from "./storage";
import {
  initialWave,
  loadWaves,
  parseWave,
  saveWave,
  waveCSV,
  wavePotential,
  type WaveRun,
  type WaveSettings,
} from "./quantumFiles";
import { number } from "./Plot";

export function QuantumLab({ runId, embedded = false, active = true }: { runId: string | null; embedded?: boolean; active?: boolean }) {
  const links = useExperimentLinks(embedded ? "" : "quantum");
  const [restored] = useState(() =>
    runId ? loadWaves().find((r) => r.id === runId) : undefined,
  );
  const [settings, setSettings] = useState<WaveSettings>(
      restored?.settings ?? initialWave,
    ),
    [potential, setPotential] = useState(() =>
      restored ? Float32Array.from(restored.potential) : wavePotential("slits"),
    );
  const [frame, setFrame] = useState<{
      density: Float32Array;
      time: number;
      norm: number;
    }>(),
    [running, setRunning] = useState(false),
    [ready, setReady] = useState(false),
    [message, setMessage] = useState(
      runId && !restored
        ? "Сохранённое состояние не найдено. Открыт опыт с двумя щелями."
        : "",
    );
  const [revision, setRevision] = useState(0);
  const [brush, setBrush] = useState(5),
    [height, setHeight] = useState(600),
    [erase, setErase] = useState(false),
    [painting, setPainting] = useState(false),
    [reset, setReset] = useState(0);
  const file = useRef<HTMLInputElement>(null),
    worker = useRef<Worker | null>(null),
    generation = useRef(0),
    runningRef = useRef(false),
    waiting = useRef(false),
    animation = useRef(0),
    pending = useRef<"save" | "file" | null>(null),
    resume = useRef<WaveRun | undefined>(restored),
    draft = useRef(potential),
    previous = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const w = new Worker(new URL("./quantum.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.current = w;
    w.onerror = () => {
      setMessage("Не удалось запустить расчёт. Перезагрузите страницу.");
      setReady(false);
      setRunning(false);
      runningRef.current = false;
    };
    return () => {
      cancelAnimationFrame(animation.current);
      w.terminate();
      worker.current = null;
    };
  }, []);
  useEffect(() => {
    const w = worker.current;
    if (!w) return;
    const g = ++generation.current;
    setReady(false);
    setRunning(false);
    runningRef.current = false;
    waiting.current = true;
    pending.current = null;
    draft.current = potential;
    w.onmessage = (event) => {
      const r = event.data;
      if (r.generation !== generation.current) return;
      if (r.type === "frame") {
        waiting.current = false;
        setFrame(r);
        setReady(true);
        if (r.time >= 1.2 - 1e-8) {
          runningRef.current = false;
          setRunning(false);
        }
        if (runningRef.current)
          animation.current = requestAnimationFrame(() => {
            if (runningRef.current && !waiting.current) {
              waiting.current = true;
              w.postMessage({ type: "step", generation: g });
            }
          });
      } else if (r.type === "state" && pending.current) {
        const run: WaveRun = {
          version: 1,
          kind: "wave2d",
          id: uniqueId(),
          createdAt: new Date().toISOString(),
          title: `Волновой пакет · t = ${number(r.time)}`,
          settings,
          potential: Array.from(potential),
          re: r.re,
          im: r.im,
          time: r.time,
        };
        try {
          if (pending.current === "save") {
            saveWave(run);
            setMessage(
              "Сохранены потенциал, параметры и текущее состояние волновой функции.",
            );
          } else
            download(
              "wave2d-state.json",
              JSON.stringify(run),
              "application/json",
            );
        } catch (error) {
          setMessage((error as Error).message);
        }
        pending.current = null;
      } else if (r.type === "error") {
        setMessage(`Расчёт остановлен: ${r.message}`);
        setReady(false);
        setRunning(false);
        runningRef.current = false;
      }
    };
    w.postMessage({
      type: "init",
      generation: g,
      potential,
      settings,
      run: resume.current,
    });
    return () => cancelAnimationFrame(animation.current);
  }, [potential, settings, reset]);

  const pause = () => {
    runningRef.current = false;
    setRunning(false);
    cancelAnimationFrame(animation.current);
  };
  useEffect(() => {
    if (!active) {
      runningRef.current = false;
      setRunning(false);
      cancelAnimationFrame(animation.current);
    }
  }, [active]);
  const toggle = () => {
    if (runningRef.current) {
      pause();
      return;
    }
    if (!ready || !frame || frame.time >= 1.2 - 1e-8) return;
    runningRef.current = true;
    setRunning(true);
    if (!waiting.current) {
      waiting.current = true;
      worker.current?.postMessage({
        type: "step",
        generation: generation.current,
      });
    }
  };
  const edit = (key: keyof WaveSettings, value: number | boolean) => {
    resume.current = undefined;
    pause();
    setMessage("");
    setSettings((v) => ({ ...v, [key]: value }));
  };
  const capture = (action: "save" | "file") => {
    pause();
    pending.current = action;
    worker.current?.postMessage({
      type: "capture",
      generation: generation.current,
    });
  };
  const applyPreset = (preset: string) => {
    resume.current = undefined;
    pause();
    setPotential(wavePotential(preset, preset === "barrier" ? 60 : 600));
    setMessage(
      "Потенциал изменён. Волновой пакет возвращён в начальное состояние.",
    );
  };
  const draw = (point: { x: number; y: number }) => {
    const last = previous.current ?? point,
      steps = Math.max(
        1,
        Math.ceil(Math.hypot(point.x - last.x, point.y - last.y)),
      );
    for (let s = 0; s <= steps; s++) {
      const x = last.x + ((point.x - last.x) * s) / steps,
        y = last.y + ((point.y - last.y) * s) / steps;
      for (
        let j = Math.max(0, Math.floor(y - brush));
        j < Math.min(config.ny, y + brush);
        j++
      )
        for (
          let i = Math.max(0, Math.floor(x - brush));
          i < Math.min(config.nx, x + brush);
          i++
        )
          if (Math.hypot(i - x, j - y) <= brush)
            draft.current[j * config.nx + i] = erase ? 0 : height;
    }
    previous.current = point;
    setRevision((v) => v + 1);
  };
  const finish = () => {
    if (!previous.current) return;
    previous.current = null;
    resume.current = undefined;
    setPainting(false);
    setPotential(draft.current.slice());
    setMessage("Потенциал обновлён. Расчёт начнётся заново.");
  };
  const importFile = async (f: File) => {
    try {
      if (f.size > 8_000_000) throw new Error("Файл больше 8 МБ.");
      const r = parseWave(await f.text());
      pause();
      resume.current = r;
      setSettings(r.settings);
      setPotential(Float32Array.from(r.potential));
      setMessage("Состояние восстановлено. Можно продолжить расчёт.");
    } catch (error) {
      setMessage((error as Error).message);
    }
  };
  useEffect(() => {
    if (embedded) return;
    const key = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLButtonElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.ctrlKey ||
        event.metaKey ||
        painting
      )
        return;
      if (event.code === "Space") {
        event.preventDefault();
        toggle();
      }
      if (event.code === "KeyR") {
        resume.current = undefined;
        pause();
        setReset((v) => v + 1);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  let left = 0,
    right = 0,
    peak = 0;
  if (frame)
    for (let j = 0; j < config.ny; j++)
      for (let i = 0; i < config.nx; i++) {
        const rho = frame.density[j * config.nx + i],
          v = rho * (config.width / config.nx) * (config.height / config.ny),
          x = -config.width / 2 + (i * config.width) / config.nx;
        peak = Math.max(peak, rho);
        if (x < -0.2) left += v;
        if (x > 0.2) right += v;
      }
  return (
    <>
      {!embedded && <>
      <div className="page-eyebrow">
        <a
          href={
            fromCourse() ? courseHref(fromCourse()!, "experiments") : "#sandbox"
          }
        >
          {fromCourse() ? "К опытам курса" : "Опыты"}
        </a>
        <span>/</span>
        <span>Квантовая физика</span>
      </div>
      <h1>Волновой пакет в потенциале</h1>
      <p className="page-description">
        Задайте начальное состояние и нарисуйте препятствие на поле.
      </p>
      </>}
      <div className={`experiment-panel quantum-lab${embedded ? " quantum-embedded" : ""}`}>
        <div className="experiment-visual">
          <div className="button-row">
            <button
              className="button primary"
              disabled={!ready || painting || (frame?.time ?? 0) >= 1.2 - 1e-8}
              onClick={toggle}
            >
              <Mark name={running ? "pause" : "play"} />
              <span>{running ? "Пауза" : "Запустить"}</span>
            </button>
            <button
              className="button"
              onClick={() => {
                resume.current = undefined;
                pause();
                setReset((v) => v + 1);
              }}
            >
              <Mark name="reset" />
              <span>С начала</span>
            </button>
            <button
              className="button ghost"
              disabled={
                !ready ||
                painting ||
                running ||
                (frame?.time ?? 0) >= 1.2 - 1e-8
              }
              onClick={() => {
                if (!waiting.current) {
                  waiting.current = true;
                  worker.current?.postMessage({
                    type: "step",
                    single: true,
                    generation: generation.current,
                  });
                }
              }}
            >
              <Mark name="step" />
              <span>Один шаг</span>
            </button>
            <span className="model-chip">t = {number(frame?.time ?? 0)}</span>
          </div>
          <QuantumSurface
            density={frame?.density}
            potential={painting ? draft.current : potential}
            revision={revision}
            disabled={!ready}
            onStart={() => {
              pause();
              setPainting(true);
              draft.current = potential.slice();
            }}
            onDraw={draw}
            onEnd={finish}
          />
          <div className="quantum-readings">
            <span>
              ∫ |ψ|² dx dy <strong>{number(frame?.norm ?? 1)}</strong>
            </span>
            <span>
              Максимум ρ <strong>{frame ? number(peak) : "—"}</strong>
            </span>
            <span>
              P(x &lt; −0,2) <strong>{number(left)}</strong>
            </span>
            <span>
              P(x &gt; 0,2) <strong>{number(right)}</strong>
            </span>
          </div>
          {!embedded && <details className="model-details">
            <summary>Как читать график</summary>
            <p>
              Высота пропорциональна плотности ρ = |ψ|², яркость растёт как √ρ
              до ρ = 2. Шаг сетки на рисунке равен 2. В условных единицах ℏ = m
              = 1.
            </p>
            <p>
              Плотность может превышать единицу. Вероятность даёт её интеграл по
              области. Вероятности слева и справа относятся к текущему моменту.
              Они ещё не обязательно равны коэффициентам отражения и
              прохождения. Поглощающий слой на краях уменьшает вероятность в
              области. Расчёт останавливается при t = 1,2.
            </p>
          </details>}
        </div>
        <aside className="experiment-settings">
          <h3>Начальное состояние</h3>
          {(
            [
              {
                key: "k",
                label: "Средний импульс",
                min: 6,
                max: 14,
                step: 0.5,
              },
              {
                key: "sigmaX",
                label: "Ширина σx",
                min: 0.35,
                max: 0.8,
                step: 0.05,
              },
              {
                key: "sigmaY",
                label: "Ширина σy",
                min: 0.6,
                max: 1.5,
                step: 0.1,
              },
            ] as const
          ).map((c) => (
            <label className="parameter" key={c.key}>
              <span>
                {c.label}
                <output>{number(settings[c.key])}</output>
              </span>
              <input
                aria-label={c.label}
                type="range"
                min={c.min}
                max={c.max}
                step={c.step}
                value={settings[c.key]}
                onChange={(e) => edit(c.key, Number(e.target.value))}
              />
            </label>
          ))}
          <label className="check-control">
            <input
              type="checkbox"
              checked={settings.absorb}
              onChange={(e) => edit("absorb", e.target.checked)}
            />
            Поглощение у краёв
          </label>
          <div className="presets">
            <p className="eyebrow">Потенциал</p>
            <button className="preset" onClick={() => applyPreset("free")}>
              Свободное движение
            </button>
            <button className="preset" onClick={() => applyPreset("barrier")}>
              Барьер V = 60
            </button>
            <button className="preset" onClick={() => applyPreset("slits")}>
              Две щели V = 600
            </button>
          </div>
          <label className="parameter">
            <span>
              Высота кисти V<output>{height}</output>
            </span>
            <input
              aria-label="Высота кисти"
              type="range"
              min={0}
              max={600}
              step={10}
              value={height}
              onChange={(e) => setHeight(Number(e.target.value))}
            />
          </label>
          <label className="parameter">
            <span>
              Радиус кисти, ячейки<output>{brush}</output>
            </span>
            <input
              aria-label="Радиус кисти"
              type="range"
              min={2}
              max={12}
              value={brush}
              onChange={(e) => setBrush(Number(e.target.value))}
            />
          </label>
          <button
            className="button"
            aria-pressed={erase}
            onClick={() => setErase((v) => !v)}
          >
            {erase ? "Ластик включён" : "Включить ластик"}
          </button>
          <p className="plot-explanation">
            Изменение потенциала или начальных параметров начинает опыт заново.
            Кисть работает и пальцем на экране.
          </p>
        </aside>
        {!embedded && <div className="experiment-actions">
          <div className="action-toolbar">
            <button
              className="button primary"
              disabled={!ready || painting}
              onClick={() => capture("save")}
            >
              Сохранить состояние
            </button>
            {ready && frame && !painting && (
              <AssistantPanel
                onCapture={pause}
                getContext={() => quantumContext(settings, potential, frame)}
              />
            )}
            {links.test && (
              <a className="button" href={links.test}>
                Пройти тест
              </a>
            )}
            <ActionMenu label="Файлы">
              <button
                className="button"
                disabled={!ready || painting}
                onClick={() => capture("file")}
              >
                Файл состояния
              </button>
              <button
                className="button"
                disabled={!ready || painting || !frame}
                onClick={() => {
                  if (frame) {
                    pause();
                    download(
                      "wave2d-density.csv",
                      waveCSV(frame.density, potential, frame.time, settings),
                      "text/csv;charset=utf-8",
                    );
                  }
                }}
              >
                Скачать плотность CSV
              </button>
              <button className="button" onClick={() => file.current?.click()}>
                Загрузить состояние
              </button>
            </ActionMenu>
            <input
              ref={file}
              hidden
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = "";
              }}
            />
          </div>
          <Feedback
            message={message}
            kind={
              /остановлен|не удалось|ошиб/i.test(message) ? "error" : "info"
            }
          />
          {!ready && !message && <p role="status">Подготовка расчёта…</p>}
          <details className="model-details">
            <summary>Как устроен расчёт</summary>
            <p>
              Двумерное уравнение Шрёдингера, расщепление Стрэнга и FFT. Сетка
              256 × 128 узлов в области 12 × 8, шаг времени 0,001. Без
              поглощения границы периодические. Включённый слой ослабляет
              уходящие волны, но не исключает слабых отражений. На границах
              барьера и щелей потенциал усреднён по площади ячейки. Файл
              состояния содержит комплексную волновую функцию, потенциал и
              параметры, поэтому расчёт можно продолжить с сохранённого момента.
              Если высокий пик выходит за границы графика, на экране указан
              множитель высоты. Числа и цветовая шкала сохраняются. В CSV длина
              обозначена L, время T и энергия E. Для точных коэффициентов
              прохождения нужна проверка сходимости при уменьшении шагов по
              времени и координатам.
            </p>
          </details>
        </div>}
        {embedded && <Feedback message={message} kind={/остановлен|не удалось|ошиб/i.test(message) ? "error" : "info"} />}
      </div>
    </>
  );
}
