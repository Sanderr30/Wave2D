import { useCallback, useEffect, useState } from "react";
import { en } from "../content/en";
import type { SceneIndex } from "../content/en";
import { samplePosition } from "../physics/gaussian";
import { measurementSigma } from "../scenes/measurements";
import { defaultCamera } from "../scenes/projection";
import { normalizeEndTime, stepsToLimit } from "../physics/simulationLimit";
import { config, normalizeSlitWidth } from "../physics/doubleSlit";

function initialScene(): SceneIndex {
  const index = en.scenes.findIndex(
    (scene) => `#${scene.id}` === window.location.hash,
  );
  return (index < 0 ? 0 : index) as SceneIndex;
}

const autoplay = () =>
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function usePresentation(controlledScene?: SceneIndex) {
  const [scene, setScene] = useState<SceneIndex>(
    () => controlledScene ?? initialScene(),
  );
  const [running, setRunning] = useState(
    () => (controlledScene ?? initialScene()) !== 6 && autoplay(),
  );
  const [reset, setReset] = useState(0);
  const [density, setDensity] = useState(
    () => (controlledScene ?? initialScene()) === 2,
  );
  const [samples, setSamples] = useState<number[]>([]);
  const [time, setTime] = useState(0);
  const [complete, setComplete] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [slitWidth, setSlitWidth] = useState(config.slitWidth);

  const [potential, setPotential] = useState<Float32Array>(
    () => new Float32Array(config.nx * config.ny),
  );
  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<"draw" | "eraser" | "rotate">("draw");

  const [camera, setCamera] = useState(defaultCamera);
  const [endTime, setEndTime] = useState(config.endTime);

  const navigate = useCallback((index: number) => {
    const next = Math.max(
      0,
      Math.min(en.scenes.length - 1, index),
    ) as SceneIndex;
    window.location.hash = en.scenes[next].id;
  }, []);

  const restart = useCallback(() => {
    setReset((value) => value + 1);
    setTime(0);
    setSamples([]);
    setComplete(false);
    setRunning(true);
  }, []);

  const togglePlay = useCallback(() => {
    if (complete) restart();
    else setRunning((value) => !value);
  }, [complete, restart]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      console.warn("Fullscreen unavailable", error);
    }
  }, []);

  useEffect(() => {
    const onHash = () => {
      const next = initialScene();
      setScene(next);
      setTime(0);
      setDensity(next === 2);
      setSamples([]);
      setComplete(false);
      setEditing(false);
      setRunning(next !== 6 && autoplay());
    };
    const onFullscreen = () => setFullscreen(!!document.fullscreenElement);
    if (controlledScene === undefined)
      window.addEventListener("hashchange", onHash);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement
      )
        return;
      if (
        controlledScene !== undefined &&
        (event.key.startsWith("Arrow") ||
          /^[1-7]$/.test(event.key) ||
          event.code === "KeyF")
      )
        return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        navigate(scene + 1);
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        navigate(scene - 1);
      }
      if (/^[1-7]$/.test(event.key)) navigate(Number(event.key) - 1);
      if (
        event.code === "Space" &&
        !(event.target instanceof HTMLButtonElement)
      ) {
        event.preventDefault();
        togglePlay();
      }
      if (event.code === "KeyR" || event.key.toLowerCase() === "r") restart();
      if (event.code === "KeyF" || event.key.toLowerCase() === "f")
        void toggleFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scene, navigate, restart, togglePlay, toggleFullscreen]);

  const onTime = useCallback((value: number) => setTime(value), []);
  const onComplete = useCallback(() => {
    setRunning(false);
    setComplete(true);
  }, []);
  const chooseDensity = (value: boolean) => {
    setDensity(value);
    if (!value) setSamples([]);
  };
  const sample = () =>
    setSamples(
      Array.from({ length: 48 }, () =>
        samplePosition(Math.random, measurementSigma),
      ),
    );
  const changeSlitWidth = (value: number) => {
    setSlitWidth(normalizeSlitWidth(value));
    setTime(0);
    setComplete(false);
  };

  const changeEndTime = (value: number) => {
    const next = normalizeEndTime(value);
    setEndTime(next);
    if (scene >= 5) {
      const ended = stepsToLimit(time, next) === 0;
      setComplete(ended);
      if (ended) setRunning(false);
    }
  };
  const resetView = () => setCamera(defaultCamera);

  const beginDrawing = () => {
    setRunning(false);
    setComplete(false);
    setEditing(true);
    setTime(0);
  };
  const endDrawing = () => setEditing(false);

  return {
    camera,
    setCamera,
    resetView,
    endTime,
    changeEndTime,
    potential,
    editing,
    tool,
    setTool,
    setPotential,
    beginDrawing,
    endDrawing,
    scene,
    running,
    reset,
    density,
    samples,
    time,
    fullscreen,
    slitWidth,
    changeSlitWidth,
    navigate,
    restart,
    togglePlay,
    toggleFullscreen,
    onTime,
    onComplete,
    chooseDensity,
    sample,
  };
}
