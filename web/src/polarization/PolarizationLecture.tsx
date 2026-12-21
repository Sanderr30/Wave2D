import { useCallback, useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { polarization } from "../content/polarization";
import { usePolarization, useCopy, useUi } from "../content/i18n";
import type { SceneIndex } from "../content/en";
import { TopBar } from "../components/TopBar";
import { SceneMenu } from "../components/SceneMenu";
import { Icon } from "../components/Icon";
import { WaveStage } from "./WaveStage";
import {
  BrewsterDiagram,
  IntensityGraph,
  NicolDiagram,
} from "./OpticsDiagrams";
import { fresnel, transmission, pulseLength } from "./physics";
function initialScene(): SceneIndex {
  return Math.max(
    0,
    polarization.scenes.findIndex(
      (s) => `#polarization/${s.id}` === window.location.hash,
    ),
  ) as SceneIndex;
}
const autoplay = () =>
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function Slider({
  label,
  value,
  min = 0,
  max,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="polar-slider">
      <span>
        {label}
        <output>
          {Number(value.toFixed(2))}
          {unit}
        </output>
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}
export function PolarizationLecture({
  controlledScene,
}: { controlledScene?: SceneIndex } = {}) {
  const c = usePolarization(),
    en = useCopy(),
    ui = useUi();
  const [scene, setScene] = useState<SceneIndex>(
    () => controlledScene ?? initialScene(),
  );
  const [running, setRunning] = useState(autoplay),
    [reset, setReset] = useState(0);
  const [angle, setAngle] = useState(0),
    [degree, setDegree] = useState(0.6);
  const [phase, setPhase] = useState(90),
    [ratio, setRatio] = useState(1);
  const [duration, setDuration] = useState(1),
    [incidence, setIncidence] = useState(56.31),
    [index, setIndex] = useState(1.5);
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const visual = useRef<HTMLDivElement>(null);
  const navigate = useCallback((value: number) => {
    window.location.hash = `polarization/${polarization.scenes[Math.max(0, Math.min(6, value))].id}`;
  }, []);
  const restart = useCallback(() => {
    setReset((v) => v + 1);
    setAngle(0);
    setDegree(0.6);
    setPhase(90);
    setRatio(1);
    setDuration(1);
    setIncidence(56.31);
    setIndex(1.5);
    setRunning(autoplay());
  }, []);
  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      console.warn("Fullscreen unavailable", error);
    }
  }, []);
  useEffect(() => {
    const hash = () => {
        setScene(initialScene());
        restart();
      },
      full = () => setFullscreen(!!document.fullscreenElement);
    if (controlledScene === undefined)
      window.addEventListener("hashchange", hash);
    document.addEventListener("fullscreenchange", full);
    return () => {
      window.removeEventListener("hashchange", hash);
      document.removeEventListener("fullscreenchange", full);
    };
  }, [restart]);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = gsap.fromTo(
      visual.current,
      { opacity: 0, y: 12 },
      { opacity: 1, y: 0, duration: 0.65, ease: "power2.out" },
    );
    return () => {
      animation.kill();
    };
  }, [scene]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLTextAreaElement ||
        (event.target instanceof Element &&
          !!event.target.closest("dialog,[popover]")) ||
        event.defaultPrevented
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
        setRunning((v) => !v);
      }
      if (event.code === "KeyR" || event.key.toLowerCase() === "r") restart();
      if (event.code === "KeyF" || event.key.toLowerCase() === "f")
        void toggleFullscreen();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [scene, navigate, restart, toggleFullscreen]);
  useEffect(() => {
    if (scene !== 3 || !running) return;
    let frame = 0,
      previous = performance.now();
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(now - previous, 60));
      previous = now;
      setAngle((v) => (v + dt * 0.012) % 180);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [scene, running]);
  const data = c.scenes[scene],
    intensity = transmission(angle, scene === 3 ? degree : 1);
  const Content = controlledScene !== undefined ? "div" : "main";
  return (
    <div
      className={`presentation polarization scene-polar-${scene} ${controlledScene !== undefined ? "embedded-scene" : ""}`}
    >
      <TopBar
        topic={c.topic}
        badge={ui.optics}
        fullscreen={fullscreen}
        onFullscreen={() => void toggleFullscreen()}
      />
      <Content className="polar-content">
        <div className="scene-annotations" key={scene}>
          <p className="scene-kicker">
            <span>{String(scene + 1).padStart(2, "0")}</span>
            {data.kicker}
          </p>
          <h1>{data.title}</h1>
          <div className="state-equation">{data.equation}</div>
        </div>
        <div className="polar-visual" ref={visual}>
          {(scene === 0 || scene === 1 || scene === 2 || scene === 4) && (
            <WaveStage
              key={scene}
              scene={scene}
              running={running}
              reset={reset}
              angle={angle}
              phase={phase}
              ratio={ratio}
              duration={duration}
            />
          )}
          {scene === 3 && <IntensityGraph angle={angle} degree={degree} />}
          {scene === 5 && <NicolDiagram />}
          {scene === 6 && <BrewsterDiagram angle={incidence} index={index} />}
        </div>
        <div className="polar-interaction">
          <div className="polar-controls glass-surface">
            {controlledScene !== undefined && scene !== 5 && (
              <div className="polar-actions">
                {scene !== 6 && (
                  <button
                    className="studio-btn"
                    aria-label={running ? en.pause : en.play}
                    onClick={() => setRunning((v) => !v)}
                  >
                    <Icon name={running ? "pause" : "play"} />
                    <span>{running ? en.pause : en.play}</span>
                  </button>
                )}
                <button
                  className="studio-btn"
                  onClick={restart}
                  aria-label={en.reset}
                  title={en.reset}
                >
                  <Icon name="reset" />
                </button>
              </div>
            )}
            {scene === 0 && (
              <>
                <Slider
                  label={c.duration}
                  value={duration}
                  min={0.2}
                  max={3}
                  step={0.1}
                  unit={` ${ui.ns}`}
                  onChange={(v) => {
                    setDuration(v);
                    setReset((k) => k + 1);
                  }}
                />
                <div className="polar-reading">
                  <span>{c.length}</span>
                  <strong>
                    {pulseLength(duration).toFixed(3)}{" "}
                    <small>{ui.meters}</small>
                  </strong>
                </div>
              </>
            )}
            {scene === 1 && (
              <Slider
                label={c.plane}
                value={angle}
                max={180}
                unit="°"
                onChange={setAngle}
              />
            )}
            {(scene === 2 || scene === 3) && (
              <>
                <Slider
                  label={c.analyzer}
                  value={angle}
                  max={180}
                  unit="°"
                  onChange={(v) => {
                    setAngle(v);
                    if (scene === 3) setRunning(false);
                  }}
                />
                {scene === 3 && (
                  <Slider
                    label={c.degree}
                    value={degree}
                    max={1}
                    step={0.01}
                    onChange={setDegree}
                  />
                )}
                <div className="polar-reading">
                  <span>{c.intensity}</span>
                  <strong>
                    {(intensity * 100).toFixed(1)}
                    <small>% I₀</small>
                  </strong>
                  <span className="intensity-track">
                    <span style={{ width: `${intensity * 100}%` }} />
                  </span>
                </div>
              </>
            )}
            {scene === 4 && (
              <>
                <div className="segmented">
                  {[c.linear, c.circular, c.elliptical].map((label, i) => (
                    <button
                      key={label}
                      aria-pressed={
                        i === 0
                          ? phase === 0 || phase === 180
                          : i === 1
                            ? phase === 90 && ratio === 1
                            : phase !== 0 &&
                              phase !== 180 &&
                              (phase !== 90 || ratio !== 1)
                      }
                      onClick={() => {
                        setPhase(i === 0 ? 0 : 90);
                        setRatio(i === 2 ? 0.45 : 1);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <Slider
                  label={c.phase}
                  value={phase}
                  max={180}
                  unit="°"
                  onChange={setPhase}
                />
                <Slider
                  label={c.ratio}
                  value={ratio}
                  min={0.1}
                  max={1}
                  step={0.05}
                  onChange={setRatio}
                />
              </>
            )}
            {scene === 5 && (
              <div className="nicol-key">
                <span>↘ {c.ordinary}</span>
                <span>→ {c.extraordinary}</span>
              </div>
            )}
            {scene === 6 && (
              <>
                <Slider
                  label={c.incidence}
                  value={incidence}
                  min={0}
                  max={85}
                  step={0.01}
                  unit="°"
                  onChange={setIncidence}
                />
                <Slider
                  label={c.index}
                  value={index}
                  min={1.1}
                  max={2}
                  step={0.01}
                  onChange={setIndex}
                />
                <button
                  className="next-scene"
                  onClick={() => setIncidence(fresnel(0, index).brewster)}
                >
                  {ui.setBrewster}
                </button>
              </>
            )}
          </div>
          <p className="polar-note">{data.note}</p>
        </div>
      </Content>
      <footer hidden={controlledScene !== undefined} className="lecture-footer">
        <div className="playback-controls glass-surface">
          {scene !== 5 && scene !== 6 && (
            <button
              className="icon-button"
              onClick={() => setRunning((v) => !v)}
              aria-label={running ? en.pause : en.play}
            >
              <Icon name={running ? "pause" : "play"} />
            </button>
          )}
          <button
            className="icon-button"
            onClick={restart}
            aria-label={en.reset}
          >
            <Icon name="reset" />
          </button>
        </div>
        <nav className="scene-navigation" aria-label={ui.progression}>
          <button
            className="icon-button"
            disabled={scene === 0}
            onClick={() => navigate(scene - 1)}
            aria-label={en.previous}
          >
            <Icon name="previous" />
          </button>
          <div className="scene-progress">
            {c.scenes.map((s, i) => (
              <button
                key={s.id}
                aria-current={scene === i ? "step" : undefined}
                aria-label={`${ui.scene} ${i + 1}: ${s.nav}`}
                onClick={() => navigate(i)}
              >
                <span />
              </button>
            ))}
          </div>
          <button
            className="next-scene"
            disabled={scene === 6}
            onClick={() => navigate(scene + 1)}
            aria-label={en.next}
          >
            {ui.nextScene}
            <Icon name="next" />
          </button>
        </nav>
        <SceneMenu scene={scene} scenes={c.scenes} onSelect={navigate} />
      </footer>
    </div>
  );
}
