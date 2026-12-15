import { config as waveConfig } from "../physics/doubleSlit";
import type { WaveSettings } from "./quantumFiles";
import { course, relatedExperiments } from "./course";
import { sourcesForTopic, sourceHref } from "./syllabus";
import {
  type Experiment,
  type Parameters,
  type Point,
  readings,
} from "./models";
import { workshopById, type WorkshopId, type Knobs } from "./workshops";
import { workshopReading } from "./workshopData";
export type ContextSource = {
  id: string;
  title: string;
  href: string;
  text: string;
};
export type AssistantContext = {
  version: 2;
  kind: "topic" | "graph" | "workshop" | "reference" | "quantum";
  title: string;
  topicId?: number;
  modelId?: string;
  formula?: string;
  assumptions?: string;
  parameters?: { key: string; label: string; value: number; unit: string }[];
  readings?: { label: string; value: number; unit: string }[];
  graph?: {
    xLabel: string;
    xUnit: string;
    yLabel: string;
    yUnit: string;
    selected: Point;
    points: Point[];
  };
  spatialSnapshot?: {
    nx: number;
    ny: number;
    width: number;
    height: number;
    densityMeans: number[];
    potentialMaxima: number[];
    description: string;
  };
  state?: Record<string, number | boolean>;
  sources: ContextSource[];
};
const normalized = (s: string) => s.toLowerCase().replace(/ё/g, "е");
export function topicSources(topicId: number): ContextSource[] {
  const topic = course.find((t) => t.id === topicId);
  if (!topic) return [];
  return [
    {
      id: `topic-${topicId}`,
      title: topic.title,
      href: `#lecture/${topicId}`,
      text: topic.sections
        .map((s) => `${s.title}: ${s.text}${s.formula ? "\n" + s.formula : ""}`)
        .join("\n")
        .slice(0, 10000),
    },
    ...sourcesForTopic(topicId).map((s) => ({
      id: `pdf-${s.id}`,
      title: `Лекция ${s.id}. ${s.title}`,
      href: sourceHref(s.id),
      text: `Темы исходной лекции: ${s.outline.join("; ")}. Полный PDF не передаётся в этом запросе.`,
    })),
  ];
}
export function referenceContext(
  question: string,
  fallback = "",
): AssistantContext {
  const tokens =
    normalized(question || fallback)
      .match(/[а-яa-z0-9]{3,}/g)
      ?.filter(
        (w) =>
          ![
            "как",
            "что",
            "это",
            "при",
            "для",
            "или",
            "почему",
            "чем",
            "такое",
            "объясни",
            "такой",
            "когда",
          ].includes(w),
      ) ?? [];
  const ranked = course
    .flatMap((l) =>
      l.sections.map((s, index) => ({
        l,
        s,
        index,
        score: tokens.reduce(
          (score, t) =>
            score +
            (normalized(s.title).includes(t) ? 6 : 0) +
            (normalized((s.terms ?? []).join(" ")).includes(t) ? 4 : 0) +
            (normalized(s.text).includes(t) ? 2 : 0) +
            (normalized(l.title).includes(t) ? 0.5 : 0),
          0,
        ),
      })),
    )
    .filter(
      ({ s, score }) =>
        score > 0 &&
        tokens.some((t) =>
          normalized(
            `${s.title} ${s.text} ${(s.terms ?? []).join(" ")}`,
          ).includes(t),
        ),
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  return {
    version: 2,
    kind: "reference",
    title: "Вопрос по справочнику",
    sources: ranked.map(({ l, s, index }) => ({
      id: `topic-${l.id}-${index}`,
      title: `${l.title}: ${s.title}`,
      href: `#lecture/${l.id}?section=${index}`,
      text:
        s.text +
        (s.formula ? "\n" + s.formula : "") +
        (s.sourceRef
          ? `\nИсточник: лекция ${s.sourceRef.lecture}, с. ${s.sourceRef.page}–${s.sourceRef.end}.`
          : ""),
    })),
  };
}
export function topicContext(id: number): AssistantContext {
  return {
    version: 2,
    kind: "topic",
    title: course.find((l) => l.id === id)?.title ?? "Тема курса",
    topicId: id,
    sources: topicSources(id),
  };
}
export function graphContext(
  e: Experiment,
  p: Parameters,
  data: Point[],
  cursor: number,
): AssistantContext {
  const topicId = course.find((l) =>
    relatedExperiments[l.id]?.includes(e.id),
  )?.id;
  const index = Math.min(
    data.length - 1,
    Math.max(0, Math.round(cursor * (data.length - 1))),
  );
  const stride = Math.max(1, Math.ceil(data.length / 120));
  const points = data
    .filter((_, i) => i % stride === 0)
    .map(([x, y]) => [x, y] as Point);
  if (points.at(-1)?.[0] !== data.at(-1)?.[0]) points.push([...data.at(-1)!]);
  return {
    version: 2,
    kind: "graph",
    title: e.title,
    topicId,
    modelId: e.id,
    formula: e.formula,
    assumptions: e.assumption,
    parameters: e.controls.map((c) => ({
      key: c.key,
      label: c.label,
      value: p[c.key],
      unit: c.unit,
    })),
    readings: readings(e, p).map(([label, value, unit]) => ({
      label,
      value,
      unit,
    })),
    graph: {
      xLabel: e.xLabel,
      xUnit: e.xUnit,
      yLabel: e.yLabel,
      yUnit: e.yUnit,
      selected: [...data[index]],
      points,
    },
    sources: topicId ? topicSources(topicId) : [],
  };
}
export function workshopContext(
  id: WorkshopId,
  p: Knobs,
  time: number,
  source: boolean,
  inserted: boolean,
  initial: number,
): AssistantContext {
  const w = workshopById(id)!;
  return {
    version: 2,
    kind: "workshop",
    title: w.title,
    topicId: w.lesson,
    modelId: id,
    formula:
      id === "polarizers" && !inserted
        ? String.raw`I/I_0=\tfrac12\cos^2\beta`
        : w.formula,
    assumptions: w.limits,
    parameters: w.controls.map((c) => ({
      key: c.key,
      label: c.label,
      value: p[c.key],
      unit: c.unit,
    })),
    readings: workshopReading(id, p, time, source, inserted, initial).map(
      ([label, value, unit]) => ({ label, value, unit }),
    ),
    state: {
      animationTime: time,
      sourceOn: source,
      middleInserted: inserted,
      initialCurrent: initial,
    },
    sources: topicSources(w.lesson),
  };
}
export function contextText(context: AssistantContext) {
  return JSON.stringify(context, null, 2);
}

/** Block averages preserve integrated probability; max potential keeps thin barriers visible. */
export function quantumContext(
  settings: WaveSettings,
  potential: Float32Array,
  frame: { density: Float32Array; time: number; norm: number },
): AssistantContext {
  const nx = 32,
    ny = 16,
    bx = waveConfig.nx / nx,
    by = waveConfig.ny / ny,
    densityMeans: number[] = [],
    potentialMaxima: number[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      let sum = 0,
        max = 0;
      for (let dy = 0; dy < by; dy++)
        for (let dx = 0; dx < bx; dx++) {
          const k = (j * by + dy) * waveConfig.nx + i * bx + dx;
          sum += frame.density[k];
          max = Math.max(max, potential[k]);
        }
      densityMeans.push(sum / (bx * by));
      potentialMaxima.push(max);
    }
  return {
    version: 2,
    kind: "quantum",
    title: "Двумерный волновой пакет",
    topicId: 15,
    modelId: "wave2d",
    formula: String.raw`i\partial_t\psi=(-\tfrac12\nabla^2+V)\psi`,
    assumptions:
      "ℏ = m = 1. Расщепление Стрэнга и FFT, сетка 256 × 128, Δt = 0,001. Высота 3D-поверхности — плотность вероятности, а не координата z. Без поглощения границы периодические. Передаётся укрупнённый снимок плотности и потенциала, без фазы ψ; по нему нельзя восстановить состояние или точно вычислить дальнейшую эволюцию.",
    parameters: [
      {
        key: "k",
        label: "Начальный волновой вектор вдоль x",
        value: settings.k,
        unit: "1/ед. длины",
      },
      {
        key: "sigmaX",
        label: "Начальная ширина пакета σx",
        value: settings.sigmaX,
        unit: "ед. длины",
      },
      {
        key: "sigmaY",
        label: "Начальная ширина пакета σy",
        value: settings.sigmaY,
        unit: "ед. длины",
      },
    ],
    readings: [
      {
        label: "Вероятность в расчётной области ∫|ψ|² dx dy",
        value: frame.norm,
        unit: "",
      },
      { label: "Время", value: frame.time, unit: "ед. времени" },
    ],
    state: {
      absorption: settings.absorb,
      animationTime: frame.time,
      dt: waveConfig.dt,
    },
    spatialSnapshot: {
      nx,
      ny,
      width: waveConfig.width,
      height: waveConfig.height,
      densityMeans,
      potentialMaxima,
      description:
        "Область x∈[−6,6), y∈[−4,4), строки по y снизу вверх. В каждом блоке 8×8 узлов: средняя плотность и максимальный потенциал. Узкие особенности сглажены; массивы не являются точной сеткой решателя.",
    },
    sources: topicSources(15),
  };
}
