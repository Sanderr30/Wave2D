import { SlideImage } from "./SlideImage";
import { PhysicsDrawing } from "../PhysicsDrawing";
import { visualFor } from "../LessonFigure";
import { memo, useId, useRef, useEffect, type ReactNode } from "react";
import {
  defaults,
  experimentById,
  sampleExperiment,
  type Experiment,
  type Parameters,
} from "../models";
import { hasQuestion, type Slide } from "./deck";

const paths = {
  grid: "M5 3h3q2 0 2 2v3q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm11 0h3q2 0 2 2v3q0 2-2 2h-3q-2 0-2-2V5q0-2 2-2ZM5 14h3q2 0 2 2v3q0 2-2 2H5q-2 0-2-2v-3q0-2 2-2Zm11 0h3q2 0 2 2v3q0 2-2 2h-3q-2 0-2-2v-3q0-2 2-2Z",
  more: "M6 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0m7 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0m7 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0",
  minus: "M5 12h14",
  fit: "M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5M8 9h8v6H8z",
  overlap: "M3 3h12v12H3zM9 9h12v12H9z",
  drag: "M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3M19 9l3 3-3 3M9 19l3 3 3-3",
  resize: "M3 12h18m-5-5 5 5-5 5M8 7l-5 5 5 5",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3v4M21 14v3m-3 4h3",
  back: "M20 12H4m7-7-7 7 7 7",
  close: "M6 6l12 12M6 18 18 6",
  plus: "M12 5v14M5 12h14",
  up: "M6 14l6-6 6 6",
  down: "M6 10l6 6 6-6",
  previous: "M14 6 8 12l6 6",
  next: "M10 6l6 6-6 6",
  save: "M4 3h12l5 5v13H3V3z M8 3v6h8V3M7 21v-8h10v8",
  cloud: "M7 18H6a4 4 0 0 1-1-8 7 7 0 0 1 13-1 5 5 0 0 1 0 10h-1M8 14l3 3 6-6",
  folder: "M3 17V6q0-2 2-2h4l3 3h7q2 0 2 2v8q0 3-3 3H6q-3 0-3-3ZM3 11h18",
  play: "M3 4h18v13H3ZM12 17v4M8 21h8M10 8l5 2.5L10 13z",
  start: "M7 4 20 12 7 20Z",
  pause: "M8 5v14M16 5v14",
  stop: "M5 5h14v14H5Z",
  share: "M12 16V3m-5 5 5-5 5 5M5 12H3v9h18v-9h-2",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2",
  undo: "M9 5l-6 6 6 6M3 11h10q8 0 8 8",
  redo: "M15 5l6 6-6 6m6-6H11q-8 0-8 8",
  paste: "M9 5H6v16h12V5h-3M9 3h6v4H9zM9 13h6m-3-3v6",
  copy: "M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2",
  duplicate:
    "M11 8h7q3 0 3 3v7q0 3-3 3h-7q-3 0-3-3v-7q0-3 3-3Zm3.5 3.5v6m-3-3h6M15 5q0-2-2-2H5Q3 3 3 5v8q0 2 2 2",
  image:
    "M6 4h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V7q0-3 3-3Zm-3 13 5-5 4 4 4-5 5 6M16 8a1 1 0 1 0 0 .1",
  hidden: "M3 3l18 18M10 5q7-1 12 7l-3 4m-3 2q-8 3-14-6l4-5m3 2a4 4 0 0 0 6 6",
  users:
    "M16 20v-1a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v1M9.5 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7ZM16 4a3.5 3.5 0 0 1 0 7m2 3a5 5 0 0 1 3 5v1",
  link: "m10 14 4-4M7 10l-2 2a5 5 0 1 0 7 7l2-2M17 14l2-2a5 5 0 1 0-7-7l-2 2",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  text: "M4 8V5h16v3M12 5v15M8 20h8",
  formula: "M19 4h-3q-2 0-3 4l-3 9q-1 4-5 3M7 10h10",
  experiment: "M8 3h8M10 3v7L4 19q-.5 2 2 2h12q2.5 0 2-2l-6-9V3M8 14h8",
  question: "M4 5h16v13H9l-5 3ZM10 10a2 2 0 1 1 3 1.8l-1 1M12 15v.1",
  cover: "M3 5h18v14H3ZM7 9h10M7 13h6",
  check: "M4 12l5 5L20 6",
  screen: "M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
  poll: "M5 20V10m7 10V4m7 16v-7",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      className="studio-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: (() => void) | undefined;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    (el.querySelector<HTMLInputElement>("input.studio-input") ?? el).focus({
      preventScroll: true,
    });
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close?.();
      }}
      className={"studio-dialog" + (wide ? " wide" : "")}
    >
      <header>
        <h2 id={id}>{title}</h2>
        <button
          className="studio-icon-btn"
          aria-label="Закрыть"
          disabled={!close}
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

// Decorative traces. Only Plot uses numerical experiment data.
export const CoverArt = memo(function CoverArt() {
  const y = (x: number, offset: number) =>
    142 -
    103 * Math.sin(x * 0.018 + offset) * Math.exp(-((x - 505) ** 2) / 137000);
  return (
    <svg
      className="cover-art"
      viewBox="0 0 900 280"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
    >
      <path d="M0 142H900" stroke="#42424e" strokeDasharray="3 7" />
      {[-0.62, 0.62, 0].map((phase, i) => {
        const color = ["#a2bb70", "#ffa647", "#ff689a"][i];
        const px = [124, 719, 440][i],
          py = y(px, phase);
        const curve = Array.from(
          { length: 301 },
          (_, n) => (n ? "L" : "M") + n * 3 + "," + y(n * 3, phase).toFixed(2),
        ).join("");
        return (
          <g key={i}>
            <path
              d={curve + " V142 H0 Z"}
              fill={color}
              fillOpacity={i === 2 ? 0.08 : 0.022}
            />
            <path
              d={curve}
              fill="none"
              stroke={color}
              strokeOpacity={i === 2 ? 1 : 0.65}
              strokeWidth={i === 2 ? 3 : 2}
            />
            <path
              d={"M" + px + " 16V267"}
              stroke={color}
              strokeDasharray="5 6"
              strokeOpacity=".64"
            />
            <circle
              cx={px}
              cy={py}
              r="12"
              fill="#14151b"
              stroke={color}
              strokeWidth="1.5"
            />
            <circle cx={px} cy={py} r="6" fill={color} />
          </g>
        );
      })}
    </svg>
  );
});
export const Curve = memo(function Curve({
  model,
  parameters,
}: {
  model: Experiment;
  parameters?: Parameters;
}) {
  const p = parameters ?? defaults(model);
  const values = sampleExperiment(model, p).map(([, value]) => value);
  const count = values.length;
  const min = Math.min(...values, 0),
    max = Math.max(...values, 0);
  const y = (n: number) => 65 - ((n - min) / (max - min || 1)) * 57;
  return (
    <svg
      className="studio-curve"
      viewBox="0 0 180 72"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <path stroke="currentColor" opacity=".25" d={"M0 " + y(0) + "H180"} />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray={model.id === "spectrum" ? "3 4" : undefined}
        d={values
          .map(
            (n, i) =>
              (i ? "L" : "M") +
              ((i * 180) / (count - 1)).toFixed(2) +
              "," +
              y(n).toFixed(2),
          )
          .join("")}
      />
      {model.id === "spectrum" &&
        values.map((v, i) => (
          <circle
            key={i}
            cx={(i * 180) / (count - 1)}
            cy={y(v)}
            r={2.5}
            fill="currentColor"
          />
        ))}
    </svg>
  );
});
export function ExperimentPreview({ id, parameters }: { id: string; parameters?: Parameters }) {
  if (id === "quantum") return <PhysicsDrawing kind="tunnel" label="Волновой пакет в потенциале" />;
  const model = experimentById(id);
  return model ? <Curve model={model} parameters={parameters} /> : null;
}
export const templateName = {
  cover: "Титульный",
  text: "Текст и формула",
  experiment: "Опыт",
  question: "Вопрос",
};
export const Thumb = memo(function Thumb({ slide: s }: { slide: Slide }) {
  const extraModel = s.extras?.find((e) => e.kind === "experiment");
  const model = s.experiment ?? extraModel?.value;
  const picture = s.extras?.find((e) => e.kind === "image");
  return (
    <span
      aria-hidden="true"
      className={
        "studio-thumb thumb-" +
        s.kind +
        (model && !picture ? " with-model" : "")
      }
    >
      <b>{s.title || s.question || templateName[s.kind]}</b>
      {picture && <SlideImage picture={picture} thumbnail />}
      {s.kind === "cover" && !model && !s.noArt && !picture && <CoverArt />}
      {model && !picture && <ExperimentPreview id={model} parameters={s.experiment ? s.parameters : extraModel?.parameters} />}
      {s.visual?.includes("/audience/") ? (
        <Icon name="qr" />
      ) : (
        s.kind === "text" &&
        !picture &&
        !model &&
        (s.text || s.formula || s.extras?.length ? (
          <span className="thumb-excerpt">
            {s.text?.slice(0, 100) || s.extras?.[0]?.value.slice(0, 100)}
            {s.formula && <span>{s.formula.slice(0, 52)}</span>}
          </span>
        ) : (
          <span className="thumb-lines">
            <i />
            <i />
            <i />
          </span>
        ))
      )}
      {hasQuestion(s) && !picture && (
        <span className="thumb-options">
          {s.options?.slice(0, 4).map((_, i) => (
            <i key={i} />
          ))}
        </span>
      )}
    </span>
  );
});

export function LectureCover({ id, title }: { id: number; title: string }) {
  const section = id === 10 ? 2 : id === 12 ? 1 : 0;
  return (
    <span className="card-diagram" aria-hidden="true">
      <PhysicsDrawing kind={visualFor(id, section)} t={0.75} label={title} />
    </span>
  );
}
