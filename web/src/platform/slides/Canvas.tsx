import { QuantumLab } from "../QuantumLab";
import { quantumExperiment } from "./slideExperiments";
import { SlideImage } from "./SlideImage";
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
import {
  hasQuestion,
  optionRemoved,
  validFormula,
  type Picture,
  type Slide,
} from "./deck";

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

type ModelProps = {
  active?: boolean;
  labeled?: boolean;
  slide: Pick<Slide, "experiment" | "parameters">;
  change?: (patch: { parameters: Parameters }) => void;
  choose?: () => void;
};

export function Model(props: ModelProps) {
  if (props.slide.experiment === "quantum") return (
    <div className="slide-quantum" role="group" aria-label={quantumExperiment.title}>
      {props.labeled && <h3 className="slide-model-title">{quantumExperiment.title}</h3>}
      {props.choose && <button className="studio-link change-model" onClick={props.choose}><Icon name="experiment" />Сменить опыт</button>}
      <QuantumLab runId={null} embedded active={props.active} />
    </div>
  );
  return <GraphModel {...props} />;
}

function GraphModel({
  slide,
  change,
  choose,
  active = true,
  labeled = false,
}: ModelProps) {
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
  useLayoutEffect(() => {
    if (!active) {
      setEvolving(false);
      setRunning(false);
    }
  }, [active, setEvolving, setRunning]);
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
    <div className="slide-model" role="group" aria-label={e.title}>
      <div className="slide-plot">
        {labeled && <h3 className="slide-model-title">{e.title}</h3>}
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
      {s.localCheck && (
        <p className="slide-feedback">
          Самопроверка без комнаты. После публикации вопрос и разбор доступны по ссылке.
        </p>
      )}
      <Write
        value={s.explanation ?? ""}
        label="Разбор ответа"
        limit={2000}
        placeholder="Разбор ответа"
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
  const [height, setHeight] = useState<number>();
  const [original, edit] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (original !== undefined) {
      input.current?.focus({ preventScroll: true });
      input.current?.setSelectionRange(original.length, original.length);
    }
  }, [original]);
  if (!change)
    return (
      <div className="equation-area">
        <MathBlock value={value} />
      </div>
    );
  function begin(node: HTMLElement) {
    setHeight(node.offsetHeight);
    edit(value);
  }
  const caption = "Изменить формулу" + label.slice("Формула".length);
  return (
    <div className="equation-area">
      {original === undefined ? (
        <div
          className="equation-preview"
          role="button"
          aria-label={caption}
          title="Редактировать LaTeX"
          tabIndex={0}
          onClick={(e) => begin(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              begin(e.currentTarget);
            }
          }}
        >
          {value.trim() && !invalid ? (
            <MathBlock value={value} />
          ) : (
            <span className={invalid ? "slide-error" : ""}>
              <Icon name="formula" />
              {invalid ? "Проверьте формулу LaTeX" : "Введите формулу"}
            </span>
          )}
        </div>
      ) : (
        <div className="equation-input" style={{ minHeight: height }}>
          <label>
            <span>LaTeX</span>
            <input
              ref={input}
              aria-label={label}
              aria-invalid={invalid}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              placeholder="E = mc^2"
              maxLength={1000}
              value={value}
              onChange={(ev) => change(ev.target.value)}
              onBlur={() => edit(undefined)}
              onKeyDown={(e) => {
                if (
                  e.nativeEvent.isComposing ||
                  (e.key !== "Enter" && e.key !== "Escape")
                )
                  return;
                e.preventDefault();
                e.stopPropagation();
                if (e.key === "Escape" && value !== original) change(original);
                const area = e.currentTarget.closest(".equation-area");
                edit(undefined);
                requestAnimationFrame(() =>
                  area
                    ?.querySelector<HTMLElement>(".equation-preview")
                    ?.focus({ preventScroll: true }),
                );
              }}
            />
          </label>
          {invalid && (
            <span className="slide-error" role="status">
              Проверьте формулу LaTeX
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function Canvas({
  slide: s,
  audienceScope,
  change,
  children,
  choose,
  editImage,
  copyBlock,
  showFormula = false,
  hideFormula,
}: {
  slide: Slide;
  change?: Change;
  audienceScope?: string;
  children?: ReactNode;
  choose?: (block: string) => void;
  editImage?: (item: Picture) => void;
  copyBlock?: (block: string) => void;
  showFormula?: boolean;
  hideFormula?: () => void;
}) {
  const [answer, setAnswer] = useState(false);
  const title = s.kind === "question" ? "Текст вопроса" : "Заголовок слайда";
  const blocks: ContentBlock[] = [];
  const extraExperiments: ContentBlock[] = [];
  const multipleExperiments =
    (s.experiment ? 1 : 0) +
    (s.extras?.filter((item) => item.kind === "experiment").length ?? 0) > 1;
  if (!s.noTitle && (s.title || change)) {
    blocks.push({
      id: "title",
      name: title,
      copyable: !!s.title,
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
      copyable: !!s.text,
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
      copyable: !!s.formula,
      node: (
        <Equation
          key={s.id}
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
      node: (
        <StepVisual
          visual={s.visual}
          editing={!!change}
          scope={audienceScope ?? s.id}
        />
      ),
    });
  s.extras?.forEach((item, i) => {
    const update =
      change && (item.kind === "text" || item.kind === "formula")
        ? (value: string) =>
            change({
              extras: s.extras!.map((e) =>
                e.id === item.id ? { ...item, value } : e,
              ),
            })
        : undefined;
    const id = "extra-" + item.id;
    const name =
      (item.kind === "image"
        ? "Изображение"
        : item.kind === "formula"
          ? "Формула"
          : item.kind === "experiment"
            ? "Опыт"
            : "Текст") +
      " · блок " +
      (i + 1);
    const target = item.kind === "experiment" ? extraExperiments : blocks;
    target.push({
      id,
      name,
      copyable: !!item.value,
      experiment: item.kind === "experiment",
      action:
        item.kind === "image" && editImage
          ? {
              label: "Заменить изображение · " + (item.alt || "Иллюстрация"),
              run: () => editImage(item),
            }
          : undefined,
      node:
        item.kind === "image" ? (
          <SlideImage picture={item} selectable={!!editImage} />
        ) : item.kind === "experiment" ? (
          <Model
            key={item.value}
            slide={{ experiment: item.value, parameters: item.parameters }}
            choose={choose ? () => choose(id) : undefined}
            labeled={multipleExperiments}
            change={
              change
                ? ({ parameters }) =>
                    change({
                      extras: s.extras!.map((e) =>
                        e.id === item.id ? { ...item, parameters } : e,
                      ),
                    })
                : undefined
            }
          />
        ) : item.kind === "formula" ? (
          <Equation
            key={s.id}
            label={name}
            value={item.value}
            change={update}
          />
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
      copyable: true,
      experiment: true,
      node: (
        <Model
          key={s.id + "/" + s.experiment}
          slide={s}
          change={change}
          choose={choose ? () => choose("model") : undefined}
          labeled={multipleExperiments}
        />
      ),
    });
  blocks.push(...extraExperiments);
  if (s.question !== undefined) {
    blocks.push({
      id: "question",
      name: "Текст вопроса",
      required: true,
      node: change ? (
        <Write
          label="Текст вопроса"
          style="slide-title inline-question"
          value={s.question}
          change={(question) => change({ question })}
          limit={1000}
        />
      ) : (
        <h2 className="slide-title inline-question">
          <InlineMath text={s.question} />
        </h2>
      ),
    });
  }
  if (hasQuestion(s)) {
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
                <span className="choice-mark" aria-hidden="true">
                  {String.fromCharCode(65 + i)}
                </span>
                <span>
                  <InlineMath text={option} />
                </span>
              </div>
            ))}
          </div>
        ))
      ),
    });
  }
  const hasExperiment = blocks.some((block) => block.experiment);
  const figure =
    !hasExperiment && s.visual && visuals.get(s.visual)?.step.kind === "text";
  return (
    <section
      className={
        "slide-paper type-" +
        s.kind +
        (hasExperiment ? " has-experiment" : "") +
        (multipleExperiments ? " multiple-experiments" : "") +
        (change ? " editable" : " presenting") +
        (s.layout ? " free-slide" : "")
      }
      aria-label="Слайд"
    >
      {s.kind === "cover" && !s.noArt && !hasExperiment && <CoverArt />}
      <BlockPlane
        slide={s}
        blocks={blocks}
        change={change}
        copyBlock={copyBlock}
        hideFormula={hideFormula}
        figure={!!figure}
      />
    </section>
  );
}
