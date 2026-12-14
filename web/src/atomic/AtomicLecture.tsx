import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { useAtomic, useCopy, useUi } from "../content/i18n";
import { TopBar } from "../components/TopBar";
import { SceneMenu } from "../components/SceneMenu";
import { Icon } from "../components/Icon";
import { AtomicDiagrams } from "./AtomicDiagrams";
import { AtomicCanvas } from "./AtomicCanvas";
import {
  addElectron,
  dipoleAllowed,
  energy,
  MU_B_EV_T,
  photon,
  radius,
  tetrahedralAngle,
} from "./physics";
import { useAtomicLecture } from "./useAtomicLecture";
import type { AtomicState } from "./useAtomicLecture";
function Range({
  label,
  value,
  min = 0,
  max,
  step = 1,
  onChange,
  suffix = "",
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="atomic-range">
      <span>
        {label}
        <output>
          {Number(value.toFixed(2))}
          {suffix}
        </output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}
function Select({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: number;
  choices: readonly (number | string)[];
  onChange: (value: number) => void;
}) {
  return (
    <label className="atomic-select">
      <span>{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {choices.map((item, i) => (
          <option key={i} value={typeof item === "number" ? item : i}>
            {item}
          </option>
        ))}
      </select>
    </label>
  );
}
function Reading({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="atomic-reading">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}
function Pauli({ state: s }: { state: AtomicState }) {
  const c = useAtomic();
  const count = s.shell.reduce((sum, pair) => sum + pair.length, 0);
  return (
    <div className="pauli-experiment">
      <div className="orbital-boxes">
        {s.shell.map((pair, i) => (
          <div className="orbital-box" key={i}>
            <span>m = {i - (s.shell.length - 1) / 2}</span>
            <div className="spin-pair">
              {pair.map((spin) => (
                <span key={spin} className={spin > 0 ? "spin-up" : "spin-down"}>
                  {spin > 0 ? "↑" : "↓"}
                </span>
              ))}
            </div>
            <div className="orbital-add">
              {[1, -1].map((spin) => (
                <button
                  key={spin}
                  aria-label={`${c.orbital} ${i + 1}: ${spin > 0 ? c.addUp : c.addDown}`}
                  onClick={() => {
                    const next = addElectron(s.shell, i, spin);
                    s.setFeedback(!next);
                    if (next) s.setShell(next);
                  }}
                >
                  {spin > 0 ? "+ ↑" : "+ ↓"}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p
        className={s.feedback ? "pauli-status blocked" : "pauli-status"}
        role="status"
      >
        {s.feedback
          ? c.pauliBlocked
          : `${count} / ${s.shell.length * 2} e⁻${count === s.shell.length * 2 ? ` · ${c.full}` : ""}`}
      </p>
    </div>
  );
}
function Controls({ state: s }: { state: AtomicState }) {
  const c = useAtomic();
  const integers = (count: number, start = 0) =>
    Array.from({ length: count }, (_, i) => i + start);
  const transitionLabels = ["2p → 1s", "2s → 1s", "3d → 2p", "3d → 1s"];
  const allowed = [
    dipoleAllowed(1, 0, 0, 0, s.flip),
    dipoleAllowed(0, 0, 0, 0, s.flip),
    dipoleAllowed(2, 0, 1, 0, s.flip),
    dipoleAllowed(2, 0, 0, 0, s.flip),
  ][s.transition];
  return (
    <div className="atomic-controls">
      {s.scene === 0 && (
        <>
          <div className="segmented">
            {(["thomson", "rutherford"] as const).map((model) => (
              <button
                key={model}
                aria-pressed={s.model === model}
                onClick={() => s.setModel(model)}
              >
                {c[model]}
              </button>
            ))}
          </div>
          <Range
            label={c.impact}
            value={s.impact}
            min={-1.6}
            max={1.6}
            step={0.01}
            onChange={s.setImpact}
          />
        </>
      )}
      {s.scene === 2 && (
        <>
          <Range
            label={c.principal}
            value={s.n}
            min={1}
            max={6}
            onChange={s.setN}
          />
          <Select
            label={c.charge}
            value={s.z}
            choices={[1, 2, 3]}
            onChange={s.setZ}
          />
          <Reading label={c.stateEnergy}>
            {energy(s.n, s.z).toFixed(2)} {c.ev}
          </Reading>
          <Reading label={c.orbitRadius}>
            {radius(s.n, s.z).toFixed(1)} {c.pm}
          </Reading>
        </>
      )}
      {s.scene === 3 && (
        <>
          <Select
            label={c.upper}
            value={s.upper}
            choices={[2, 3, 4, 5, 6]}
            onChange={s.setUpper}
          />
          <Select
            label={c.lower}
            value={s.lower}
            choices={integers(s.upper - 1, 1)}
            onChange={s.setLower}
          />
          <button className="atomic-button" onClick={s.emit}>
            {c.emit}
          </button>
          <Reading label={`${photon(s.upper, s.lower).ev.toFixed(3)} ${c.ev}`}>
            {photon(s.upper, s.lower).nm.toFixed(1)} {c.nm}
          </Reading>
          <span className="spectrum-band">
            {photon(s.upper, s.lower).nm < 380
              ? c.ultraviolet
              : photon(s.upper, s.lower).nm <= 750
                ? c.visible
                : c.infrared}
          </span>
        </>
      )}
      {s.scene === 4 && (
        <Range
          label={c.voltage}
          value={s.voltage}
          max={25}
          step={0.05}
          suffix=" V"
          onChange={s.setVoltage}
        />
      )}
      {s.scene === 5 && (
        <>
          <Select
            label={c.principal}
            value={s.qn.n}
            choices={[1, 2, 3, 4]}
            onChange={(v) => s.changeQuantum("n", v)}
          />
          <Select
            label={c.orbitalNumber}
            value={s.qn.l}
            choices={integers(s.qn.n)}
            onChange={(v) => s.changeQuantum("l", v)}
          />
          <Select
            label={c.magnetic}
            value={s.qn.m}
            choices={integers(s.qn.l * 2 + 1, -s.qn.l)}
            onChange={(v) => s.changeQuantum("m", v)}
          />
          <Reading label={c.orbital}>
            {s.qn.n}
            {"spdf"[s.qn.l]} · m={s.qn.m}
          </Reading>
          <Reading label={c.radialNodes}>{s.qn.n - s.qn.l - 1}</Reading>
          <Reading label="L / ℏ">
            {Math.sqrt(s.qn.l * (s.qn.l + 1)).toFixed(2)}
          </Reading>
          <Reading label={c.capacity}>{2 * s.qn.n ** 2}</Reading>
        </>
      )}
      {s.scene === 6 && (
        <Range
          label={c.gradient}
          value={s.gradient}
          min={-1}
          max={1}
          step={0.01}
          onChange={s.setGradient}
        />
      )}
      {s.scene === 7 && (
        <>
          <Select
            label={c.shell}
            value={(s.shell.length - 1) / 2}
            choices={["s", "p", "d"]}
            onChange={(l) => {
              s.setShell(Array.from({ length: 2 * l + 1 }, () => []));
              s.setFeedback(false);
            }}
          />
          <button
            className="atomic-button"
            onClick={() => {
              s.setShell(s.shell.map(() => []));
              s.setFeedback(false);
            }}
          >
            {c.clear}
          </button>
          <button
            className="atomic-button"
            onClick={() => {
              s.setShell([[1], [1], []]);
              s.setFeedback(false);
            }}
          >
            {c.carbon}
          </button>
          <button
            className="atomic-button"
            onClick={() => {
              s.setShell([
                [1, -1],
                [1, -1],
                [1, -1],
              ]);
              s.setFeedback(false);
            }}
          >
            {c.neon}
          </button>
        </>
      )}
      {s.scene === 8 && (
        <>
          <Range
            label={c.field}
            value={s.field}
            max={10}
            step={0.1}
            suffix=" T"
            onChange={s.setField}
          />
          <Select
            label={c.transition}
            value={s.transition}
            choices={transitionLabels}
            onChange={s.setTransition}
          />
          <button
            className="atomic-button"
            aria-pressed={s.flip}
            onClick={() => s.setFlip(!s.flip)}
          >
            {c.spinFlip}
          </button>
          <Reading label={c.splitting}>
            {(MU_B_EV_T * s.field * 1000).toFixed(3)} meV
          </Reading>
          <span
            className={`transition-status ${allowed ? "allowed" : ""}`}
            role="status"
          >
            {allowed ? c.allowed : c.forbidden}
          </span>
        </>
      )}
      {s.scene === 9 && (
        <>
          <Range
            label={c.mixing}
            value={s.time / 6}
            max={1}
            step={0.01}
            onChange={s.scrub}
          />
          <div className="segmented">
            <button aria-pressed={s.time === 0} onClick={() => s.scrub(0)}>
              {c.atomicBasis}
            </button>
            <button aria-pressed={s.time === 6} onClick={() => s.scrub(1)}>
              {c.hybridBasis}
            </button>
          </div>
          <Reading label={c.bondAngle}>{tetrahedralAngle.toFixed(2)}°</Reading>
        </>
      )}
      {s.scene === 10 && (
        <>
          <Range
            label={c.assembly}
            value={s.time / 6}
            max={1}
            step={0.01}
            onChange={s.scrub}
          />
          <button
            className="atomic-button"
            aria-pressed={s.lobes}
            onClick={() => s.setLobes(!s.lobes)}
          >
            {s.lobes ? c.hideLobes : c.showLobes}
          </button>
          <Reading label={c.bondAngle}>{tetrahedralAngle.toFixed(2)}°</Reading>
        </>
      )}
    </div>
  );
}
export function AtomicLecture({ scene }: { scene?: number } = {}) {
  const s = useAtomicLecture(scene),
    c = useAtomic(),
    en = useCopy(),
    ui = useUi();
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const visual = useRef<HTMLDivElement>(null);
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      console.warn("Fullscreen unavailable", error);
    }
  };
  useEffect(() => {
    const full = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", full);
    return () => document.removeEventListener("fullscreenchange", full);
  }, []);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = gsap.fromTo(
      visual.current,
      { opacity: 0 },
      { opacity: 1, duration: 0.45 },
    );
    return () => {
      animation.kill();
    };
  }, [s.scene]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement
      )
        return;
      if (
        scene !== undefined &&
        (event.key.startsWith("Arrow") ||
          /^[1-9]$/.test(event.key) ||
          event.code === "KeyF")
      )
        return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        s.navigate(s.scene + 1);
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        s.navigate(s.scene - 1);
      }
      if (/^[1-9]$/.test(event.key)) s.navigate(Number(event.key) - 1);
      if (
        event.code === "Space" &&
        !(event.target instanceof HTMLButtonElement)
      ) {
        event.preventDefault();
        s.togglePlay();
      }
      if (event.code === "KeyR" || event.key.toLowerCase() === "r") s.restart();
      if (event.code === "KeyF" || event.key.toLowerCase() === "f")
        void toggleFullscreen();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [s.scene, s.togglePlay, s.navigate, s.restart]);
  const data = c.scenes[s.scene];
  const Content = scene !== undefined ? "div" : "main";
  return (
    <div
      className={`presentation atomic-lecture ${scene !== undefined ? "embedded-scene" : ""}`}
    >
      <TopBar
        fullscreen={fullscreen}
        onFullscreen={() => void toggleFullscreen()}
        topic={c.topic}
        badge={c.badge}
      />
      <Content className="atomic-content">
        <div className="scene-annotations">
          <p className="scene-kicker">
            <span>{String(s.scene + 1).padStart(2, "0")}</span>
            {data.kicker}
          </p>
          <h1 key={s.scene}>{data.title}</h1>
          <div className="state-equation">{data.equation}</div>
        </div>
        <div className="atomic-visual" ref={visual}>
          {[5, 9, 10].includes(s.scene) ? (
            <AtomicCanvas key={s.scene} state={s} />
          ) : s.scene === 7 ? (
            <Pauli state={s} />
          ) : (
            <AtomicDiagrams state={s} />
          )}
        </div>
        <div className="atomic-interaction">
          <Controls state={s} />
          <p className="atomic-note">{data.note}</p>
        </div>
      </Content>
      <footer className="lecture-footer">
        <div className="playback-controls glass-surface">
          {![5, 7, 8].includes(s.scene) && (
            <button
              className="icon-button"
              aria-label={s.running ? en.pause : en.play}
              onClick={s.togglePlay}
            >
              <Icon name={s.running ? "pause" : "play"} />
            </button>
          )}
          <button
            className="icon-button"
            aria-label={en.reset}
            onClick={s.restart}
          >
            <Icon name="reset" />
          </button>
        </div>
        <nav className="scene-navigation" aria-label={ui.progression}>
          <button
            className="icon-button"
            aria-label={en.previous}
            disabled={s.scene === 0}
            onClick={() => s.navigate(s.scene - 1)}
          >
            <Icon name="previous" />
          </button>
          <div className="scene-progress">
            {c.scenes.map((scene, i) => (
              <button
                key={scene.id}
                title={scene.nav}
                aria-label={`${ui.scene} ${i + 1}: ${scene.nav}`}
                aria-current={i === s.scene ? "step" : undefined}
                onClick={() => s.navigate(i)}
              >
                <span />
              </button>
            ))}
          </div>
          <button
            className="next-scene"
            aria-label={en.next}
            disabled={s.scene === c.scenes.length - 1}
            onClick={() => s.navigate(s.scene + 1)}
          >
            {ui.nextScene}
            <Icon name="next" />
          </button>
        </nav>
        <SceneMenu scene={s.scene} scenes={c.scenes} onSelect={s.navigate} />
      </footer>
    </div>
  );
}
