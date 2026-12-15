import {
  useState,
  useMemo,
  useRef,
  useLayoutEffect,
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
import { useExperimentTime, useGraphCursor } from "../experimentPlayback";
import { MathBlock } from "../MathBlock";
import { InlineMath, MarkdownWithMath } from "../MarkdownWithMath";
import { visuals } from "./templates";
import { StepVisual } from "./StepVisual";
import { BlockPlane, type ContentBlock } from "./BlockPlane";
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
  caret,
}: {
  value: string;
  label: string;
  change: (s: string) => void;
  limit: number;
  style?: string;
  placeholder?: string;
  caret?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (caret === undefined) return;
    const field = ref.current!;
    field.focus({ preventScroll: true });
    field.setSelectionRange(caret, caret);
  }, [caret]);
  useLayoutEffect(() => {
    const el = ref.current!;
    const update = () => {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + 2 + "px";
    };
    update();
    let width = el.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (el.offsetWidth !== width) {
        width = el.offsetWidth;
        update();
      }
    });
    observer.observe(el);
    void document.fonts.ready.then(() => {
      if (el.isConnected) update();
    });
    return () => observer.disconnect();
  }, [value]);
  return (
    <textarea
      className={"slide-write " + style}
      ref={ref}
      rows={1}
      aria-label={label}
      placeholder={placeholder}
      value={value}
      maxLength={limit}
      onChange={(e) => change(e.target.value)}
    />
  );
}

export function Model({
  slide,
  change,
  choose,
}: {
  slide: Slide;
  change?: Change;
  choose?: () => void;
}) {
  const e = experimentById(slide.experiment!)!;
  const initial = useMemo(
    () => slide.parameters ?? defaults(e),
    [slide.parameters, e],
  );
  const [local, setLocal] = useState(initial);
  const { evolving, setEvolving, toggleTime } = useExperimentTime(
    e,
    local,
    setLocal,
  );
  // Preview frames never enter the editor's undo stack or autosave queue.
  const p = change && !evolving ? initial : local;
  const data = useMemo(() => sampleExperiment(e, p), [e, p]);
  const { cursor, setCursor, running, setRunning, toggleCursor } =
    useGraphCursor();
  const point = data[Math.round((data.length - 1) * cursor)];
  const set = (parameters: Parameters) => {
    setRunning(false);
    setEvolving(false);
    if (change) change({ parameters });
    else setLocal(parameters);
  };
  const select = (pos: number) => {
    setRunning(false);
    setCursor(pos);
  };
  const timeAxis = e.xLabel === "Время";
  const clockAction = change
    ? evolving
      ? "Завершить просмотр движения"
      : "Проверить движение"
    : evolving
      ? "Остановить эволюцию"
      : "Изменять время";
  return (
    <div className="slide-model">
      <div className="slide-plot">
        {choose && (
          <button className="studio-link change-model" onClick={choose}>
            <Icon name="experiment" />
            Сменить опыт
          </button>
        )}
        <div className="slide-scan">
          <button
            className="studio-btn"
            title={running ? "Остановить маркер" : "Пройти по графику"}
            aria-label={
              timeAxis
                ? undefined
                : running
                  ? "Остановить маркер"
                  : "Двигать маркер"
            }
            onClick={toggleCursor}
          >
            {!timeAxis && <Icon name={running ? "pause" : "start"} />}
            {running ? "Пауза" : timeAxis ? "Пуск" : "Маркер"}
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
          <output aria-live={running || evolving ? "off" : "polite"}>
            <span>{number(point[0])}</span> {e.xUnit} ·{" "}
            <span>{number(point[1])}</span> {e.yUnit}
          </output>
        </div>
        <MiniScene data={data} experiment={e} parameters={p} point={point} />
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
          <div
            className={c.key === "time" ? "time-setting" : undefined}
            key={c.key}
          >
            {c.key === "time" && (
              <button
                type="button"
                className="studio-icon-btn"
                aria-label={clockAction}
                title={clockAction}
                onClick={() => toggleTime(change ? initial : undefined)}
              >
                <Icon name={evolving ? (change ? "stop" : "pause") : "start"} />
              </button>
            )}
            <label>
              <span>
                {c.label}{" "}
                <output
                  aria-live={evolving && c.key === "time" ? "off" : "polite"}
                >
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
                aria-valuetext={number(p[c.key]) + (c.unit ? " " + c.unit : "")}
                onChange={(ev) =>
                  set({
                    ...(change ? initial : p),
                    [c.key]: Number(ev.target.value),
                  })
                }
              />
            </label>
          </div>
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
            set(change ? defaults(e) : initial);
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

function sourceOffset(text: string, x: number, y: number, parent: Element) {
  const point = document.caretPositionFromPoint?.(x, y);
  const range = !point && document.caretRangeFromPoint?.(x, y);
  const node = point?.offsetNode || (range && range.startContainer);
  if (
    !node ||
    !parent.contains(node) ||
    node.nodeType !== Node.TEXT_NODE ||
    !node.textContent
  )
    return text.length;
  const match = text.indexOf(node.textContent);
  const offset = point?.offset ?? (range ? range.startOffset : 0);
  return match < 0 ? text.length : match + offset;
}

function TextBlock({
  value,
  label,
  change,
  placeholder,
  limit = 8000,
}: {
  value: string;
  label: string;
  change?: (value: string) => void;
  placeholder?: string;
  limit?: number;
}) {
  const [edit, setEdit] = useState(false);
  const [caret, setCaret] = useState<number>();
  const rich = /[$\\*_`~\[\]<>]|^ {0,3}(?:[#>+-]|\d+\. )/m.test(value);
  if (change && (!rich || edit))
    return (
      <div
        onFocus={() => setEdit(true)}
        onBlur={() => {
          setEdit(false);
          setCaret(undefined);
        }}
      >
        <Write
          value={value}
          label={label}
          caret={caret}
          style="slide-description"
          change={change}
          placeholder={placeholder}
          limit={limit}
        />
      </div>
    );
  return (
    <div
      className="slide-description"
      {...(change
        ? {
            role: "button",
            tabIndex: 0,
            "aria-label":
              label === "Текст слайда"
                ? "Изменить текст"
                : "Изменить " + label.toLowerCase(),
            onClick: (e) => {
              e.preventDefault();
              setCaret(
                sourceOffset(value, e.clientX, e.clientY, e.currentTarget),
              );
              setEdit(true);
            },
            onKeyDown: (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setCaret(value.length);
                setEdit(true);
              }
            },
          }
        : {})}
    >
      <MarkdownWithMath text={value} />
    </div>
  );
}

function Equation({
  value,
  change,
  label,
}: {
  value: string;
  change?: (v: string) => void;
  label: string;
}) {
  const invalid = useMemo(() => !validFormula(value), [value]);
  return (
    <div className="equation-area">
      {value && !invalid && <MathBlock value={value} />}
      {invalid && (
        <p className="slide-error" role="status">
          Проверьте формулу LaTeX
        </p>
      )}
      {change && (
        <div className="equation-input">
          <Icon name="formula" />
          <input
            aria-label={label}
            aria-invalid={invalid}
            placeholder="LaTeX"
            maxLength={1000}
            value={value}
            onChange={(ev) => change(ev.target.value)}
          />
        </div>
      )}
    </div>
  );
}

export function Canvas({
  slide: s,
  change,
  children,
  choose,
  showFormula = false,
  hideFormula,
}: {
  slide: Slide;
  change?: Change;
  children?: ReactNode;
  choose?: () => void;
  showFormula?: boolean;
  hideFormula?: () => void;
}) {
  const [answer, setAnswer] = useState(false);
  const title = s.kind === "question" ? "Текст вопроса" : "Заголовок слайда";
  const blocks: ContentBlock[] = [];
  if (!s.noTitle && (s.title || change)) {
    blocks.push({
      id: "title",
      name: title,
      required: s.kind === "question",
      node: change ? (
        <Write
          label={title}
          style="slide-title"
          value={s.title}
          change={(title) => change({ title })}
          limit={s.kind === "question" ? 1000 : 300}
        />
      ) : (
        <h1 className="slide-title">
          <InlineMath text={s.title} />
        </h1>
      ),
    });
  }
  if (
    !s.noText &&
    (s.text ||
      (change &&
        (!s.visual ||
          visuals.get(s.visual)?.step.kind === "text" ||
          s.text === "")))
  ) {
    const text = (
      <TextBlock
        label="Текст слайда"
        value={s.text ?? ""}
        change={change ? (text) => change({ text }) : undefined}
        placeholder={
          s.kind === "cover"
            ? "Подзаголовок"
            : s.kind === "question"
              ? "Условие задачи"
              : s.kind === "experiment"
                ? "Условие опыта"
                : "Текст слайда"
        }
      />
    );
    blocks.push({
      id: "text",
      name: "Текст слайда",
      node: s.reveal ? (
        <div className="step-reading">
          {change ? (
            <button
              className="studio-link"
              onClick={() => change({ reveal: undefined })}
            >
              Показывать сразу
            </button>
          ) : (
            <button
              className="studio-btn primary"
              onClick={() => setAnswer(!answer)}
            >
              {answer ? "Скрыть ответ" : "Показать ответ"}
            </button>
          )}
          {(change || answer) && text}
        </div>
      ) : (
        text
      ),
    });
  }
  if (s.formula || (change && (showFormula || s.formula === ""))) {
    blocks.push({
      id: "formula",
      name: "Формула",
      node: (
        <Equation
          label="Формула"
          value={s.formula || ""}
          change={change ? (formula) => change({ formula }) : undefined}
        />
      ),
    });
  }
  if (s.visual)
    blocks.push({
      id: "visual",
      name: "Иллюстрация",
      node: <StepVisual visual={s.visual} editing={!!change} slideId={s.id} />,
    });
  s.extras?.forEach((item, i) => {
    const update = change
      ? (value: string) =>
          change({
            extras: s.extras!.map((e) =>
              e.id === item.id ? { ...e, value } : e,
            ),
          })
      : undefined;
    const name =
      (item.kind === "formula" ? "Формула" : "Текст") + " · блок " + (i + 1);
    blocks.push({
      id: "extra-" + item.id,
      name,
      node:
        item.kind === "formula" ? (
          <Equation label={name} value={item.value} change={update} />
        ) : (
          <TextBlock
            label={name}
            limit={2000}
            placeholder="Текст"
            value={item.value}
            change={update}
          />
        ),
    });
  });
  if (s.experiment)
    blocks.push({
      id: "model",
      name: "Опыт",
      node: (
        <Model
          key={s.id + "/" + s.experiment}
          slide={s}
          change={change}
          choose={choose}
        />
      ),
    });
  if (s.kind === "question") {
    blocks.push({
      id: "answers",
      name: "Варианты ответа",
      node: change ? (
        <QuestionEditor slide={s} change={change} />
      ) : (
        (children ?? (
          <div className="slide-choices">
            {s.options!.map((option, i) => (
              <div className="slide-choice" key={i}>
                <InlineMath text={option} />
              </div>
            ))}
          </div>
        ))
      ),
    });
  }
  const figure =
    !s.experiment && s.visual && visuals.get(s.visual)?.step.kind === "text";
  return (
    <section
      className={
        "slide-paper type-" +
        s.kind +
        (s.experiment ? " has-experiment" : "") +
        (change ? " editable" : " presenting") +
        (s.layout ? " free-slide" : "")
      }
      aria-label="Слайд"
    >
      {s.kind === "cover" && !s.noArt && !s.experiment && <CoverArt />}
      <BlockPlane
        slide={s}
        blocks={blocks}
        change={change}
        hideFormula={hideFormula}
        figure={!!figure}
      />
    </section>
  );
}
