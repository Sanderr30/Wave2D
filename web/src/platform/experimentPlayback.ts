import {
  useCallback,
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Experiment, Parameters } from "./models";

function animate(advance: (elapsedMs: number) => void) {
  let previous = performance.now();
  const tick = (now: number) => {
    advance(Math.min(100, Math.max(0, now - previous)));
    previous = now;
    frame = requestAnimationFrame(tick);
  };
  let frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

export function useGraphCursor() {
  const [cursor, setCursor] = useState(0);
  const [running, setRunning] = useState(false);
  const finished = cursor >= 1;
  const toggleCursor = useCallback(() => {
    setCursor((v) => (v >= 1 ? 0 : v));
    setRunning((v) => !v);
  }, []);
  useEffect(() => {
    if (!running) return;
    if (finished) {
      setRunning(false);
      return;
    }
    return animate((ms) => setCursor((v) => Math.min(1, v + ms / 10000)));
  }, [running, finished]);
  return { cursor, setCursor, running, setRunning, toggleCursor };
}

// Model time is independent of the sampling cursor along the horizontal axis.
export function useExperimentTime(
  experiment: Experiment,
  parameters: Parameters,
  setParameters: Dispatch<SetStateAction<Parameters>>,
  autoplay = false,
) {
  const time = experiment.controls.find((c) => c.key === "time");
  const [evolving, setEvolving] = useState(
    () =>
      autoplay &&
      !!time &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const toggleTime = useCallback(
    (start?: Parameters) => {
      if (!time) return;
      if (!evolving)
        setParameters((current) => {
          const p = start ?? current;
          return p.time < time.max ? p : { ...p, time: time.min };
        });
      setEvolving(!evolving);
    },
    [evolving, setParameters, time],
  );

  const finished = time && parameters.time >= time.max;
  useEffect(() => {
    if (!time || !evolving) return;
    if (finished) {
      setEvolving(false);
      return;
    }
    // Only the coherent packet slider spans exactly one period. The other
    // windows can end out of phase or show a free packet spreading.
    const periodic = experiment.id === "coherent-oscillator";
    const span = time.max - time.min;
    return animate((delta) => {
      setParameters((p) => {
        const next = p.time + (delta * span) / 8000;
        const value =
          periodic && next >= time.max ? next - span : Math.min(time.max, next);
        return { ...p, time: value };
      });
    });
  }, [evolving, experiment.id, finished, setParameters, time]);
  return { evolving, setEvolving, toggleTime };
}
