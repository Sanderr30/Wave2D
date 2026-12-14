import { useCallback, useEffect, useState } from "react";
import { atomic } from "../content/atomic";
export const atomicSceneIndex = (hash: string) =>
  Math.max(
    0,
    atomic.scenes.findIndex((s) => hash === `#atomic/${s.id}`),
  );
const autoplay = () =>
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export function useAtomicLecture(controlledScene?: number) {
  const [scene, setScene] = useState(
    () => controlledScene ?? atomicSceneIndex(window.location.hash),
  );
  const [running, setRunning] = useState(
    () =>
      autoplay() &&
      ![5, 7, 8].includes(
        controlledScene ?? atomicSceneIndex(window.location.hash),
      ),
  );
  const [time, setTime] = useState(0),
    [reset, setReset] = useState(0);
  const [model, setModel] = useState<"thomson" | "rutherford">("rutherford");
  const [impact, setImpact] = useState(0.65),
    [n, setN] = useState(2),
    [z, setZ] = useState(1);
  const [upper, setUpper] = useState(3),
    [lower, setLower] = useState(2),
    [voltage, setVoltage] = useState(12);
  const [qn, setQn] = useState({ n: 2, l: 1, m: 0 });
  const [gradient, setGradient] = useState(1),
    [field, setField] = useState(0);
  const [transition, setTransition] = useState(0),
    [flip, setFlip] = useState(false),
    [lobes, setLobes] = useState(true);
  const [shell, setShell] = useState<number[][]>([[1], [1], []]),
    [feedback, setFeedback] = useState(false);
  const navigate = useCallback((value: number) => {
    const next = Math.max(0, Math.min(atomic.scenes.length - 1, value));
    window.location.hash = `atomic/${atomic.scenes[next].id}`;
  }, []);
  const restart = useCallback((next: number) => {
    setTime(0);
    setReset((v) => v + 1);
    setRunning(autoplay() && ![5, 7, 8].includes(next));
    setModel("rutherford");
    setImpact(0.65);
    setN(2);
    setZ(1);
    setUpper(3);
    setLower(2);
    setVoltage(12);
    setQn({ n: 2, l: 1, m: 0 });
    setGradient(1);
    setField(0);
    setTransition(0);
    setFlip(false);
    setLobes(true);
    setShell([[1], [1], []]);
    setFeedback(false);
  }, []);
  useEffect(() => {
    const hash = () => {
      const next = atomicSceneIndex(window.location.hash);
      setScene(next);
      restart(next);
    };
    if (controlledScene === undefined)
      window.addEventListener("hashchange", hash);
    return () => window.removeEventListener("hashchange", hash);
  }, [restart]);
  useEffect(() => {
    if (!running) return;
    let frame = 0,
      previous = performance.now();
    const tick = (now: number) => {
      // A callback's frame timestamp can precede the effect's performance.now().
      const dt = Math.max(0, Math.min((now - previous) / 1000, 0.05));
      previous = now;
      setTime((t) => Math.min(6, t + dt));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);
  useEffect(() => {
    if (time >= 6) setRunning(false);
  }, [time]);
  const togglePlay = useCallback(() => {
    if (time >= 6) {
      setTime(0);
      setRunning(true);
    } else setRunning((v) => !v);
  }, [time]);
  const scrub = (value: number) => {
    setRunning(false);
    setTime(value * 6);
  };
  const emit = () => {
    setTime(0);
    setRunning(true);
  };
  const changeQuantum = (key: "n" | "l" | "m", value: number) =>
    setQn((old) => {
      const next = { ...old, [key]: value };
      next.l = Math.min(next.l, next.n - 1);
      next.m = next.l === 0 ? 0 : Math.max(-next.l, Math.min(next.l, next.m));
      return next;
    });
  return {
    scene,
    navigate,
    restart: () => restart(scene),
    running,
    time,
    togglePlay,
    reset,
    scrub,
    emit,
    model,
    setModel,
    impact,
    setImpact,
    n,
    setN,
    z,
    setZ,
    upper,
    setUpper: (value: number) => {
      setUpper(value);
      if (lower >= value) setLower(value - 1);
    },
    lower,
    setLower,
    voltage,
    setVoltage,
    qn,
    changeQuantum,
    gradient,
    setGradient,
    field,
    setField,
    transition,
    setTransition,
    flip,
    setFlip,
    lobes,
    setLobes,
    shell,
    setShell,
    feedback,
    setFeedback,
  };
}
export type AtomicState = ReturnType<typeof useAtomicLecture>;
