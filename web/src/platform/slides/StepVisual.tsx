import { AudienceTask } from "../Classroom";
import { lazy, Suspense } from "react";
import { visuals } from "./templates";
import { MotionScene } from "../MotionScene";
import { LessonFigure } from "../LessonFigure";
import { Plot, number } from "../Plot";
import { experimentById, sampleExperiment, type Point } from "../models";
import type { TeachingPlot } from "../teaching";
import { WorkshopScene } from "../WorkshopScene";
import type { SceneIndex } from "../../content/en";
const Quantum = lazy(() =>
  import("../../SchrodingerLecture").then((m) => ({
    default: m.SchrodingerLecture,
  })),
);
const Atomic = lazy(() =>
  import("../../atomic/AtomicLecture").then((m) => ({
    default: m.AtomicLecture,
  })),
);
const Polar = lazy(() =>
  import("../../polarization/PolarizationLecture").then((m) => ({
    default: m.PolarizationLecture,
  })),
);

function LessonPlot({ experiment, parameters, at }: TeachingPlot) {
  const e = experimentById(experiment)!;
  const point: Point | null =
    at === undefined ? null : [at, e.value(at, parameters)];
  return (
    <div className="lesson-figure figure-compact lesson-plot">
      <Plot
        experiment={e}
        parameters={parameters}
        data={sampleExperiment(e, parameters)}
        highlight={point}
      />
      <div className="figure-caption">
        <p>
          {e.title}
          {point && (
            <>
              {" "}
              · {number(point[0])} {e.xUnit} → {number(point[1])} {e.yUnit}
            </>
          )}
        </p>
      </div>
    </div>
  );
}

export function StepVisual({
  visual,
  editing,
  slideId,
}: {
  visual: string;
  editing: boolean;
  slideId: string;
}) {
  const entry = visuals.get(visual);
  if (!entry) return null;
  const { step: data } = entry;
  switch (data.kind) {
    case "text":
      return data.visual === "plot" ? (
        <LessonPlot {...data.plot} />
      ) : (
        <LessonFigure kind={data.visual} compact />
      );
    case "motion":
      return <MotionScene kind={data.motion} />;
    case "audience":
      return (
        <AudienceTask
          key={visual}
          model={data.workshop}
          question={data.question}
          editing={editing}
          roomScope={
            location.hash.split("?")[0].split("/").slice(0, 2).join(".") +
            "." +
            slideId
          }
        />
      );
    case "workshop":
      return <WorkshopScene id={data.workshop} presentation />;
    case "scene":
      return (
        <div className="scene-player">
          <Suspense fallback={<p role="status">Загрузка сцены…</p>}>
            {data.family === "quantum" ? (
              <Quantum scene={data.index as SceneIndex} />
            ) : data.family === "atomic" ? (
              <Atomic scene={data.index} />
            ) : (
              <Polar controlledScene={data.index as SceneIndex} />
            )}
          </Suspense>
        </div>
      );
    default:
      return null;
  }
}
