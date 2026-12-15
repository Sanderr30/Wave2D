import { investigations } from "./investigations";
import { visualFor } from "./LessonFigure";
import type { DrawingKind } from "./PhysicsDrawing";
import { workshops, type WorkshopId } from "./workshops";
import { course, relatedExperiments, controlExamples } from "./course";
import { defaults, experimentById, type Parameters } from "./models";
import { ru } from "../content/ru";
import { atomicRu } from "../content/atomic-ru";
import { polarizationRu } from "../content/polarization-ru";

export type SceneFamily = "quantum" | "atomic" | "polarization";
export type TeachingPlot = {
  experiment: string;
  parameters: Parameters;
  at?: number;
};
export type TeachingStep = {
  id: string;
  title: string;
  text?: string;
  formula?: string;
} & (
  | { kind: "text"; visual: DrawingKind }
  | { kind: "text"; visual: "plot"; plot: TeachingPlot }
  | { kind: "workshop"; workshop: WorkshopId }
  | { kind: "audience"; workshop: WorkshopId; question: string }
  | { kind: "scene"; family: SceneFamily; index: number }
  | { kind: "experiment"; experiment: string }
  | { kind: "question"; answer: string }
  | { kind: "motion"; motion: "lorentz" | "flux" | "wave" | "beats" }
);
const assigned: Record<number, [SceneFamily, number[]][]> = {
  8: [["polarization", [0]]],
  12: [["polarization", [1, 2, 3, 4, 5, 6]]],
  13: [["atomic", [0, 1, 2, 3, 4]]],
  14: [["quantum", [0, 1, 2, 3, 4]]],
  15: [["quantum", [5, 6]]],
  16: [["atomic", [5, 6, 7, 8, 9, 10]]],
};
export function splitExplanation(text: string, limit = 260): string[] {
  // Authored line breaks keep a change of topic on a separate slide.
  if (text.includes("\n"))
    return text.split("\n").flatMap((part) => splitExplanation(part, limit));
  const chunks: string[] = [];
  for (const sentence of text.trim().split(/(?<=[.!?])\s+/u)) {
    if (sentence.length <= limit) {
      const last = chunks.length - 1;
      if (last >= 0 && chunks[last].length + sentence.length + 1 <= limit)
        chunks[last] += " " + sentence;
      else if (sentence) chunks.push(sentence);
    } else {
      let part = "";
      for (const word of sentence.split(/\s+/)) {
        if (part && part.length + word.length + 1 > limit) {
          chunks.push(part);
          part = "";
        }
        part += (part ? " " : "") + word;
      }
      if (part) chunks.push(part);
    }
  }
  return chunks;
}
export const sceneFormula: Record<SceneFamily, string[]> = {
  quantum: [
    String.raw`x=x(t)`,
    String.raw`P(a<x<b)=\int_a^b|\psi(x)|^2\,\mathrm dx`,
    String.raw`\rho=|\psi|^2`,
    String.raw`i\hbar\frac{\partial\psi}{\partial t}=-\frac{\hbar^2}{2m}\nabla^2\psi+V\psi`,
    String.raw`\rho(x,y)=|\psi(x,y)|^2`,
    String.raw`\rho=|\psi_1+\psi_2|^2`,
    String.raw`V=V(x,y)`,
  ],
  atomic: [
    String.raw`\cot\frac\theta2\propto |b|`,
    String.raw`E_{\mathrm{rad}}>0\Rightarrow E_{\mathrm{atom}}\downarrow`,
    String.raw`E_n=-13.606\frac{Z^2}{n^2}\,\mathrm{eV};\quad r_n=a_0\frac{n^2}Z`,
    String.raw`h\nu=E_i-E_f;\quad\lambda=\frac{hc}{\Delta E}`,
    String.raw`\Delta E\approx4.9\,\mathrm{eV}`,
    String.raw`n\geq1;\quad0\leq l<n;\quad-l\leq m\leq l`,
    String.raw`S_z=\pm\frac\hbar2`,
    String.raw`N_{\mathrm{shell}}=2n^2`,
    String.raw`\Delta E=m\mu_BB;\quad\Delta l=\pm1`,
    String.raw`\cos\theta=-\frac13`,
    String.raw`\theta\approx109.47^\circ`,
  ],
  polarization: [
    String.raw`\ell=c\Delta t`,
    String.raw`\mathbf E=E_0(\cos\theta,\sin\theta)\cos(\omega t-kz)`,
    String.raw`I=I_0\cos^2\varphi`,
    String.raw`P_L=\frac{I_{\max}-I_{\min}}{I_{\max}+I_{\min}}`,
    String.raw`E_x=A\cos(\omega t-kz);\quad E_y=B\cos(\omega t-kz+\delta)`,
    String.raw`n_o\approx1.658;\quad n_e\approx1.486;\quad n_c\approx1.55`,
    String.raw`\tan\theta_B=\frac{n_2}{n_1}`,
  ],
};
// Freeze the experiment used in a worked example. Its parameters and the
// point under discussion should not change when a lab's start preset changes.
const examples: Record<number, TeachingPlot> = {
  1: { experiment: "magnetic", parameters: { current: 5 }, at: 5 },
  2: { experiment: "flux", parameters: { field: 0.5, area: 100 }, at: 90 },
  3: {
    experiment: "ampere",
    parameters: { field: 0.5, current: 5, length: 0.4 },
    at: 90,
  },
  4: {
    experiment: "induction",
    parameters: { field: 0.5, area: 100, turns: 30, frequency: 0.5 },
    at: 0.5,
  },
  5: {
    experiment: "oscillator",
    parameters: { mass: 1, stiffness: 4, damping: 0, amplitude: 1 },
    at: Math.PI,
  },
  6: {
    experiment: "resonance",
    parameters: { mass: 1, stiffness: 4, damping: 0.2, force: 1 },
    at: 2,
  },
  7: {
    experiment: "em-wave",
    parameters: { frequency: 100, amplitude: 10, time: 0 },
    at: 299792458 / 1e8,
  },
  8: {
    experiment: "standing",
    parameters: { length: 2, speed: 2, mode: 3, amplitude: 0.01, time: 0 },
    at: 2 / 3,
  },
  9: {
    experiment: "interference",
    parameters: { wavelength: 550, distance: 2, separation: 0.2, phase: 180 },
    at: 0,
  },
  10: {
    experiment: "rings",
    parameters: { wavelength: 550, radius: 1 },
    at: Math.sqrt(0.55),
  },
  11: {
    experiment: "diffraction",
    parameters: { wavelength: 550, width: 8, spacing: 25, slits: 1 },
    at: (Math.asin(0.55 / 8) * 180) / Math.PI,
  },
  12: { experiment: "malus", parameters: { degree: 1 }, at: 60 },
  13: { experiment: "spectrum", parameters: { charge: 1 }, at: 2 },
  14: { experiment: "box", parameters: { state: 1, width: 1 }, at: 0.5 },
  15: { experiment: "tunnel", parameters: { height: 3, width: 1 }, at: 3 },
};
const motion: Record<number, "lorentz" | "flux" | "wave" | "beats"> = {
  1: "lorentz",
  2: "flux",
  3: "flux",
  6: "beats",
  7: "wave",
};
export const teachingSteps: Record<number, TeachingStep[]> = Object.fromEntries(
  course.map((lesson) => {
    const scenes: TeachingStep[] = (assigned[lesson.id] ?? []).flatMap(
      ([family, indices]) =>
        indices.map((index) => {
          const data = (
            family === "quantum"
              ? ru
              : family === "atomic"
                ? atomicRu
                : polarizationRu
          ).scenes[index];
          return {
            kind: "scene" as const,
            id: `${family}/${data.id}`,
            family,
            index,
            title: data.nav,
            formula: sceneFormula[family][index],
            text: "note" in data ? data.note : data.accessible,
          };
        }),
    );
    const steps: TeachingStep[] = [];
    lesson.sections.forEach((section, i) => {
      splitExplanation(section.text).forEach((text, j) =>
        steps.push({
          kind: "text",
          id: `section-${i}-${j}`,
          title:
            j === 1 && section.continuation
              ? section.continuation.title
              : section.title,
          text,
          formula:
            j === 0
              ? section.formula
              : j === 1
                ? section.continuation?.formula
                : undefined,
          visual:
            j === 1 && section.continuation
              ? section.continuation.visual
              : visualFor(lesson.id, i),
        }),
      );
      const scene = scenes.shift();
      if (scene) steps.push(scene);
    });
    steps.push(...scenes);
    if (motion[lesson.id])
      steps.push({
        kind: "motion",
        id: "motion",
        motion: motion[lesson.id],
        title: {
          lorentz: "Движение заряда в магнитном поле",
          flux: "Поворачиваем рамку в поле",
          wave: "Поля E и B в бегущей волне",
          beats: "Сложение близких частот",
        }[motion[lesson.id]],
      });
    for (const id of relatedExperiments[lesson.id] ?? [lesson.experiment]) {
      const e = experimentById(id)!;
      steps.push({
        kind: "experiment",
        id: `experiment/${id}`,
        experiment: id,
        title: e.title,
      });
      splitExplanation(e.assumption).forEach((text, j) =>
        steps.push({
          kind: "text",
          id: `experiment/${id}/limits-${j}`,
          title: "Условия модели",
          text,
          visual: "plot",
          plot: { experiment: id, parameters: defaults(e) },
        }),
      );
    }
    for (const w of workshops.filter((w) => w.lesson === lesson.id))
      steps.push({
        kind: "workshop",
        id: `workshop/${w.id}`,
        workshop: w.id,
        title: w.title,
      });
    steps.push({
      kind: "question",
      id: "question",
      title: lesson.question,
      answer: lesson.answer,
    });
    splitExplanation(controlExamples[lesson.id]).forEach((text, j) =>
      steps.push({
        kind: "text",
        id: `example-${j}`,
        title: "Проверяем на числах",
        text,
        ...(lesson.id === 16
          ? { visual: "shells" as const }
          : { visual: "plot" as const, plot: examples[lesson.id] }),
      }),
    );
    splitExplanation(lesson.exercise).forEach((text, j) =>
      steps.push({
        kind: "text",
        id: `task-${j}`,
        title: "Попробуйте сами",
        text,
        visual: visualFor(lesson.id),
      }),
    );
    // Append new activities so saved links into existing slides remain valid.
    for (const w of workshops.filter((w) => w.lesson === lesson.id)) {
      for (const q of investigations[w.id]) {
        steps.push({
          kind: "audience",
          id: "audience/" + q.id,
          title: "Задание для аудитории",
          workshop: w.id,
          question: q.id,
        });
      }
    }
    return [lesson.id, steps];
  }),
);
/** Old bookmarks become links into the same lecture player; no second application. */
export function migrateHash(hash: string): string {
  if (hash === "collection" || hash.split("?")[0] === "presentations")
    return "course";
  if (hash === "atomic") hash = "atomic/rutherford";
  if (hash === "polarization") hash = "polarization/pulse";
  for (const [lesson, steps] of Object.entries(teachingSteps)) {
    const index = steps.findIndex(
      (s) =>
        s.kind === "scene" && (s.id === hash || s.id === `quantum/${hash}`),
    );
    if (index >= 0) return `show/${lesson}/${index}`;
  }
  return hash;
}
