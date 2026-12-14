import {
  useState,
  useMemo,
  useRef,
  useLayoutEffect,
  useEffect,
  type ReactNode,
} from "react";
import {
  defaults,
  experimentById,
  sampleExperiment,
  readings,
  type Parameters,
} from "../models";
import { Plot, MiniScene, number } from "../Plot";
import { MathBlock } from "../MathBlock";
import { MarkdownWithMath } from "../MarkdownWithMath";
import { CoverArt, Icon } from "./Visuals";
import { optionRemoved, validFormula, type Slide } from "./deck";

type Change = (update: Partial<Slide>) => void;
function Write({
  value,
  label,
  change,
  limit,
  style = "",
  placeholder = label,
  focus = false,
}: {
  value: string;
  label: string;
  change: (s: string) => void;
  limit: number;
  style?: string;
  placeholder?: string;
  focus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const update = () => {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + 2 + "px";
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [value]);
  return (
    <textarea
      className={"slide-write " + style}
      ref={ref}
      rows={1}
      aria-label={label}
      placeholder={placeholder}
      autoFocus={focus}
      value={value}
      maxLength={limit}
      onChange={(e) => change(e.target.value)}
    />
  );
}

function Model({ slide, change }: { slide: Slide; change?: Change }) {
  const e = experimentById(slide.experiment!)!;
  const [local, setLocal] = useState<Parameters>(
    () => slide.parameters ?? defaults(e),
  );
  const p = change ? (slide.parameters ?? local) : local;
  const data = useMemo(() => sampleExperiment(e, p), [e, p]);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const point = data[Math.round((data.length - 1) * cursor)];
  useEffect(() => {
    if (!playing) return;
    let previous = performance.now(),
      frame = 0;
    const tick = (now: number) => {
      const delta = Math.min(100, Math.max(0, now - previous));
      previous = now;
      setCursor((t) => (t + delta / 10000) % 1);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  const set = (parameters: Parameters) => {
    if (change) change({ parameters });
    else setLocal(parameters);
  };
  const select = (pos: number) => {
    setPlaying(false);
    setCursor(pos);
  };
  return (
    <div className="slide-model">
      <div className="slide-plot">
        <div className="slide-scan">
          <button className="studio-btn" onClick={() => setPlaying(!playing)}>
            {playing ? "Пауза" : "Пуск"}
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.001"
            value={cursor}
            aria-label="Маркер графика"
            onChange={(ev) => select(Number(ev.target.value))}
          />
          <output>
            {number(point[0])} {e.xUnit} · {number(point[1])} {e.yUnit}
          </output>
        </div>
        <MiniScene experiment={e} parameters={p} point={point} />
        <Plot
          experiment={e}
          data={data}
          parameters={p}
          cursor={cursor}
          onSelect={select}
        />
      </div>
      <div className="slide-knobs">
        {e.controls.map((c) => (
          <label key={c.key}>
            <span>
              {c.label}{" "}
              <output>
                {number(p[c.key])} {c.unit}
              </output>
            </span>
            <input
              type="range"
              min={c.min}
              max={c.max}
              step={c.step}
              value={p[c.key]}
              aria-label={c.label}
              onChange={(ev) => set({ ...p, [c.key]: Number(ev.target.value) })}
            />
          </label>
        ))}
        {readings(e, p).map(([label, v, u]) => (
          <div key={label} className="slide-reading">
            <span>{label}</span>{" "}
            <b>
              {number(v)} {u}
            </b>
          </div>
        ))}
        <button
          className="studio-link"
          onClick={() => {
            set(change ? defaults(e) : (slide.parameters ?? defaults(e)));
            select(0);
          }}
        >
          Сбросить параметры
        </button>
      </div>
    </div>
  );
}

function QuestionEditor({
  slide: s,
  change,
}: {
  slide: Slide;
  change: Change;
}) {
  const options = s.options!;
  return (
    <>
      <div className="slide-choices">
        {options.map((v, i) => (
          <div
            key={i}
            className={"slide-choice" + (s.correct === i ? " answer-key" : "")}
          >
            <label className="choice-mark" title="Верный ответ">
              <input
                type="radio"
                name={"answer-" + s.id}
                aria-label={"Верный ответ " + (i + 1)}
                checked={i === s.correct}
                onChange={() => change({ correct: i })}
              />
              {s.correct === i ? (
                <Icon name="check" />
              ) : (
                String.fromCharCode(65 + i)
              )}
            </label>
            <Write
              value={v}
              label={"Вариант " + (i + 1)}
              limit={500}
              change={(value) =>
                change({
                  options: options.map((a, j) => (j === i ? value : a)),
                })
              }
            />
            {options.length > 2 && (
              <button
                className="studio-icon-btn"
                aria-label={"Удалить вариант " + (i + 1)}
                onClick={() => change(optionRemoved(s, i))}
              >
                <Icon name="close" />
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="slide-question-tools">
        {options.length < 6 && (
          <button
            className="studio-link"
            onClick={() => change({ options: [...options, ""] })}
          >
            <Icon name="plus" />
            Вариант
          </button>
        )}
        {s.correct === undefined ? (
          <span>Отметьте верный вариант</span>
        ) : (
          <span>Верный ответ — {String.fromCharCode(65 + s.correct)}</span>
        )}
      </div>
      <Write
        value={s.explanation ?? ""}
        label="Разбор ответа"
        limit={2000}
        placeholder="Разбор после голосования"
        style="slide-feedback"
        change={(explanation) => change({ explanation })}
      />
    </>
  );
}

export function Canvas({
  slide: s,
  change,
  children,
  choose,
  showFormula = false,
}: {
  slide: Slide;
  change?: Change;
  children?: ReactNode;
  choose?: () => void;
  showFormula?: boolean;
}) {
  const [editText, setEditText] = useState(false);
  const [editFormula, setEditFormula] = useState(false);
  const invalid = useMemo(
    () => !!s.formula && !validFormula(s.formula),
    [s.formula],
  );
  const title = s.kind === "question" ? "Текст вопроса" : "Заголовок слайда";
  return (
    <section
      className={
        "slide-paper type-" + s.kind + (change ? " editable" : " presenting")
      }
      aria-label="Слайд"
    >
      {s.kind === "cover" && <CoverArt />}
      <div className="slide-content">
        {change ? (
          <Write
            label={title}
            style="slide-title"
            value={s.title}
            change={(title) => change({ title })}
            limit={s.kind === "question" ? 1000 : 300}
          />
        ) : (
          s.title && <h1 className="slide-title">{s.title}</h1>
        )}
        {change && (!s.text || editText) ? (
          <div
            onFocus={() => setEditText(true)}
            onBlur={() => setEditText(false)}
          >
            <Write
              value={s.text ?? ""}
              label="Текст слайда"
              focus={editText}
              style="slide-description"
              change={(text) => change({ text })}
              placeholder={
                s.kind === "cover"
                  ? "Подзаголовок"
                  : s.kind === "question"
                    ? "Условие задачи"
                    : s.kind === "experiment"
                      ? "Условие опыта"
                      : "Текст слайда"
              }
              limit={8000}
            />
          </div>
        ) : (
          s.text && (
            <div
              className="slide-description"
              {...(change
                ? {
                    role: "button",
                    tabIndex: 0,
                    "aria-label": "Изменить текст",
                    onClick: (e) => {
                      e.preventDefault();
                      setEditText(true);
                    },
                    onKeyDown: (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setEditText(true);
                      }
                    },
                  }
                : {})}
            >
              <MarkdownWithMath text={s.text} />
            </div>
          )
        )}
        {(s.formula || showFormula || editFormula) && (
          <div className="equation-area">
            {s.formula && !invalid && <MathBlock value={s.formula} />}
            {invalid && (
              <p className="slide-error" role="status">
                Проверьте формулу LaTeX
              </p>
            )}
            {change && (
              <div className="equation-input">
                <Icon name="formula" />
                <input
                  aria-label="Формула"
                  aria-invalid={invalid}
                  placeholder="LaTeX"
                  maxLength={1000}
                  value={s.formula || ""}
                  onFocus={() => setEditFormula(true)}
                  onBlur={() => setEditFormula(false)}
                  onChange={(ev) => change({ formula: ev.target.value })}
                />
              </div>
            )}
          </div>
        )}
        {s.kind === "experiment" && (
          <>
            {choose && (
              <button className="studio-link change-model" onClick={choose}>
                <Icon name="experiment" />
                Сменить опыт
              </button>
            )}
            <Model key={s.experiment} slide={s} change={change} />
          </>
        )}
        {s.kind === "question" && change && (
          <QuestionEditor slide={s} change={change} />
        )}
        {children}
      </div>
    </section>
  );
}
