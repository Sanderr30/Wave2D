import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Experiment, Parameters } from "./models";

function usePlayback(
  advance: (elapsedMs: number) => void,
  finished: boolean,
  initial: boolean | (() => boolean) = false,
) {
  const [running, setActive] = useState(initial);
  const frame = useRef<number | null>(null);
  const cancel = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);
  const setRunning = useCallback(
    (play: boolean) => {
      // An async import can resolve just before the next animation frame.
      // Cancel it now, before React commits the restored parameters.
      if (!play) cancel();
      setActive(play);
    },
    [cancel],
  );

  useLayoutEffect(() => {
    if (!running) return;
    if (finished) {
      setActive(false);
      return;
    }
    let previous = performance.now();
    const tick = (now: number) => {
      if (frame.current === null) return;
      frame.current = requestAnimationFrame(tick);
      advance(Math.min(100, Math.max(0, now - previous)));
      previous = now;
    };
    frame.current = requestAnimationFrame(tick);
    return cancel;
  }, [advance, cancel, finished, running]);
  return [running, setRunning] as const;
}

export function useGraphCursor() {
  const [cursor, setCursor] = useState(0);
  const advance = useCallback((ms: number) => {
    setCursor((v) => Math.min(1, v + ms / 10000));
  }, []);
  const [running, setRunning] = usePlayback(advance, cursor >= 1);
  const toggleCursor = useCallback(() => {
    setCursor((v) => (v >= 1 ? 0 : v));
    setRunning(!running);
  }, [running, setRunning]);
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
  const advance = useCallback(
    (delta: number) => {
      if (!time) return;
      // Only the coherent packet slider spans exactly one period. The other
      // windows can end out of phase or show a free packet spreading.
      const periodic = experiment.id === "coherent-oscillator";
      const span = time.max - time.min;
      setParameters((p) => {
        const next = p.time + (delta * span) / 8000;
        const value =
          periodic && next >= time.max ? next - span : Math.min(time.max, next);
        return { ...p, time: value };
      });
    },
    [experiment.id, setParameters, time],
  );
  const [evolving, setEvolving] = usePlayback(
    advance,
    !time || parameters.time >= time.max,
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
    [evolving, setEvolving, setParameters, time],
  );
  return { evolving, setEvolving, toggleTime };
}
