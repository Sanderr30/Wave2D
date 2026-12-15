import { useEffect, useId, useMemo, useState } from "react";
import {
  coherentState,
  type Experiment,
  type Parameters,
  type Point,
} from "./models";
const decimal = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 });
export const number = (v: number) =>
  Math.abs(v) > 0 && Math.abs(v) < 0.001
    ? v.toExponential(2)
    : decimal.format(v === 0 ? 0 : v);

// Keep the same scale while a standing wave passes through equilibrium
// or a free packet spreads. Include comparison data in the bounds below.
function timeBounds(e: Experiment, p: Parameters): [number, number] {
  switch (e.id) {
    case "standing":
    case "em-wave":
    case "wave":
      return [-p.amplitude, p.amplitude];
    case "coherent-oscillator":
      return [0, Math.sqrt(p.omega / Math.PI)];
    case "gaussian":
      return [0, 1 / (Math.sqrt(2 * Math.PI) * p.sigma)];
    default:
      return [0, 0];
  }
}
export function Plot({
  data,
  comparison,
  experiment: e,
  parameters: p,
  cursor = 0,
  highlight,
  onSelect,
}: {
  data: Point[];
  comparison?: Point[];
  experiment: Experiment;
  parameters: Parameters;
  cursor?: number;
  // Static worked examples may specify an exact abscissa between two
  // samples. null hides the cursor for a plot without a selected point.
  highlight?: Point | null;
  onSelect?: (cursor: number) => void;
}) {
  const id = useId();
  const [small, setSmall] = useState(
    () =>
      typeof window !== "undefined" &&
      !!window.matchMedia?.("(max-width: 650px)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia?.("(max-width: 650px)");
    if (!media) return;
    const change = () => setSmall(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  const width = small ? 360 : 700;
  // Leave room for signed energies (−122,451) and scientific notation in
  // the larger slide font. Pointer hit-testing uses the same plot area.
  const left = 88,
    right = width - 40;
  const xTicks = e.id === "spectrum" ? 7 : small ? 3 : 5;
  const [minYBound, maxYBound] = timeBounds(e, p);
  const { minX, maxX, low, high, x, y, curve, savedCurve } = useMemo(() => {
    const all = [...data, ...(comparison ?? [])],
      xs = all.map((p) => p[0]),
      ys = all.map((p) => p[1]);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      bottom = Math.min(minYBound, ...ys),
      top = Math.max(maxYBound, ...ys),
      // Sampling a symmetric wave can miss one peak by a fraction of a tick.
      symmetric = Math.abs(bottom + top) < (top - bottom) * 1e-4,
      low = bottom === top ? -1 : symmetric ? -Math.max(-bottom, top) : bottom,
      high = bottom === top ? 1 : symmetric ? -low : top,
      span = high - low || 1;
    const minY = low - span * 0.07,
      maxY = high + span * 0.12;
    const x = (v: number) =>
        left + ((v - minX) / (maxX - minX || 1)) * (right - left),
      y = (v: number) => 280 - ((v - minY) / (maxY - minY)) * 245;
    const path = (points: Point[]) =>
      points
        .map(
          ([a, b], i) =>
            `${i ? "L" : "M"}${x(a).toFixed(2)},${y(b).toFixed(2)}`,
        )
        .join(" ");
    return {
      minX,
      maxX,
      low,
      high,
      x,
      y,
      path,
      curve: path(data),
      savedCurve: comparison ? path(comparison) : "",
    };
  }, [data, comparison, left, right, minYBound, maxYBound]);
  const markers =
    e.id === "quantum-oscillator"
      ? [-1, 1].map((sign) => sign * Math.sqrt((2 * p.state + 1) / p.omega))
      : e.id === "coherent-oscillator"
        ? [coherentState(p).x]
        : [];
  const selected =
    highlight === undefined
      ? data[Math.min(data.length - 1, Math.round(cursor * (data.length - 1)))]
      : highlight;
  return (
    <div className={`plot-wrap ${small ? "plot-compact" : ""}`}>
      <svg
        viewBox={`0 0 ${width} 340`}
        onPointerDown={
          onSelect
            ? (event) => {
                const svg = event.currentTarget,
                  matrix = svg.getScreenCTM();
                if (!matrix) return;
                const p = svg.createSVGPoint();
                p.x = event.clientX;
                p.y = event.clientY;
                const local = p.matrixTransform(matrix.inverse());
                const selectedX =
                  minX +
                  Math.max(0, Math.min(1, (local.x - left) / (right - left))) *
                    (maxX - minX);
                let closest = 0;
                for (let i = 1; i < data.length; i++)
                  if (
                    Math.abs(data[i][0] - selectedX) <
                    Math.abs(data[closest][0] - selectedX)
                  )
                    closest = i;
                onSelect(closest / Math.max(1, data.length - 1));
              }
            : undefined
        }
        style={onSelect ? { cursor: "crosshair" } : undefined}
        role="img"
        aria-label={`${e.title}. По горизонтали — ${e.xLabel.toLowerCase()}. По вертикали — ${e.yLabel.toLowerCase()}.`}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0"
              stopColor="var(--plot-main, #ff729c)"
              stopOpacity=".23"
            />
            <stop
              offset="1"
              stopColor="var(--plot-main, #ff729c)"
              stopOpacity="0"
            />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = low + ((high - low || 1) * i) / 4;
          return (
            <g key={i}>
              <line
                x1={left}
                x2={right}
                y1={y(v)}
                y2={y(v)}
                className="plot-gridline"
              />
              <text x={left - 9} y={y(v) + 4} textAnchor="end">
                {number(v)}
              </text>
            </g>
          );
        })}
        {Array.from({ length: xTicks + 1 }, (_, i) => i).map((i) => {
          const v = minX + ((maxX - minX) * i) / xTicks;
          return (
            <g key={i}>
              <line
                x1={x(v)}
                x2={x(v)}
                y1="35"
                y2="280"
                className="plot-gridline"
              />
              <text x={x(v)} y="303" textAnchor="middle">
                {number(v)}
              </text>
            </g>
          );
        })}
        <text x={small ? 10 : left} y="18" className="axis-label">
          {e.yLabel}
          {e.yUnit && ", " + e.yUnit}
        </text>
        <text x={width / 2} y="333" textAnchor="middle" className="axis-label">
          {e.xLabel}
          {e.xUnit && ", " + e.xUnit}
        </text>
        {markers.map((position, index) => (
          <g key={index} data-position={position}>
            <line
              x1={x(position)}
              x2={x(position)}
              y1="35"
              y2="280"
              stroke="#ffa443"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
            <text
              x={x(position)}
              y="29"
              textAnchor="middle"
              style={{ fill: "#ffa443" }}
            >
              {markers.length === 1 ? "⟨x⟩" : index ? "+xₜ" : "−xₜ"}
            </text>
          </g>
        ))}
        {e.id !== "spectrum" && (
          <path
            d={`${curve} L${x(data.at(-1)![0])},${y(0)} L${x(data[0][0])},${y(0)} Z`}
            fill={`url(#${id})`}
          />
        )}
        <path
          d={curve}
          fill="none"
          stroke="var(--plot-main, #ff729c)"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeDasharray={e.id === "spectrum" ? "4 5" : undefined}
        />
        {e.id === "spectrum" &&
          data.map(([a, b]) => (
            <circle
              key={a}
              cx={x(a)}
              cy={y(b)}
              r="5"
              fill="var(--plot-main, #ff729c)"
            />
          ))}
        {comparison && (
          <path
            data-series="saved"
            d={savedCurve}
            fill="none"
            stroke="var(--plot-comparison, #a8cd77)"
            strokeWidth="2"
            strokeDasharray="5 5"
          />
        )}
        {selected && (
          <g>
            <line
              x1={x(selected[0])}
              x2={x(selected[0])}
              y1="35"
              y2="280"
              stroke="#ff6726"
              opacity=".86"
              strokeDasharray="3 4"
            />
            <line
              x1={left}
              x2={right}
              y1={y(selected[1])}
              y2={y(selected[1])}
              stroke="#ffa443"
              opacity=".65"
              strokeDasharray="3 4"
            />
            <circle
              cx={x(selected[0])}
              cy={y(selected[1])}
              r="5"
              fill="#ffeada"
              stroke="#ff5b1d"
              strokeWidth="3"
            />
          </g>
        )}
      </svg>
    </div>
  );
}
export function MiniScene({
  experiment: e,
  parameters: p,
  point,
  data,
}: {
  experiment: Experiment;
  parameters: Parameters;
  point: Point;
  data: Point[];
}) {
  if (e.id === "qubit") {
    // Orthographic projection. The vector is r=(sin θ cos φ, sin θ sin φ, cos θ).
    const theta = (point[0] * Math.PI) / 180,
      phi = (p.phase * Math.PI) / 180;
    const x = Math.sin(theta) * Math.cos(phi),
      y = Math.sin(theta) * Math.sin(phi),
      z = Math.cos(theta);
    const u = 136 + 56 * x,
      v = 86 - 56 * (0.96 * z + 0.28 * y);
    return (
      <svg
        viewBox="0 0 500 170"
        className="mini-scene"
        role="img"
        aria-label="Сфера Блоха и вероятности измерения вдоль оси X"
      >
        <g fill="none" stroke="#9698aa">
          <circle cx="136" cy="86" r="56" fill="#1b1c2a" />
          <ellipse cx="136" cy="86" rx="56" ry="15.68" strokeDasharray="4 3" />
          <path d="M66 86h140M136 17v139" />
        </g>
        <path
          d={"M136 86 L" + u + " " + v}
          stroke="#a8cd77"
          strokeWidth="3"
          strokeDasharray={0.96 * y - 0.28 * z > 0 ? "4 3" : undefined}
        />
        <circle cx={u} cy={v} r="5" fill="#a8cd77" />
        <g fill="#c4c6d3" fontSize="16">
          <text x="144" y="21">
            +Z
          </text>
          <text x="144" y="160">
            −Z
          </text>
          <text x="210" y="92">
            +X
          </text>
          <text x="39" y="92">
            −X
          </text>
          <text x="290" y="49">
            P(+) = {number(point[1])}
          </text>
          <text x="290" y="118">
            P(−) = {number(1 - point[1])}
          </text>
        </g>
        <rect x="290" y="65" width="172" height="22" rx="2" fill="#ff729c" />
        <rect
          x="290"
          y="65"
          width={172 * point[1]}
          height="22"
          rx="2"
          fill="#a8cd77"
        />
      </svg>
    );
  }
  if (e.id === "malus")
    return (
      <svg
        viewBox="0 0 500 170"
        className="mini-scene"
        role="img"
        aria-label="Входная поляризация и ось анализатора"
      >
        <line
          x1="45"
          y1="85"
          x2="455"
          y2="85"
          stroke="#333341"
          strokeDasharray="5 5"
        />
        <ellipse
          cx="150"
          cy="85"
          rx="33"
          ry="64"
          fill="#ff729c0c"
          stroke="#ff729c"
        />
        <ellipse
          cx="350"
          cy="85"
          rx="33"
          ry="64"
          fill="#a8cd770c"
          stroke="#a8cd77"
        />
        <line
          x1="150"
          y1="33"
          x2="150"
          y2="137"
          stroke="#ff729c"
          strokeWidth="3"
          opacity={p.degree}
        />
        {[0, 45, 90, 135].map((angle) => (
          <line
            key={angle}
            x1={150 - 24 * Math.sin((angle * Math.PI) / 180)}
            x2={150 + 24 * Math.sin((angle * Math.PI) / 180)}
            y1={85 - 52 * Math.cos((angle * Math.PI) / 180)}
            y2={85 + 52 * Math.cos((angle * Math.PI) / 180)}
            stroke="#9698aa"
            opacity={(1 - p.degree) * 0.6}
          />
        ))}
        <line
          x1={350 - 24 * Math.sin((point[0] * Math.PI) / 180)}
          y1={85 + 52 * Math.cos((point[0] * Math.PI) / 180)}
          x2={350 + 24 * Math.sin((point[0] * Math.PI) / 180)}
          y2={85 - 52 * Math.cos((point[0] * Math.PI) / 180)}
          stroke="#a8cd77"
          strokeWidth="3"
        />
        <path d="M183 85 H315" stroke="#ff729c" strokeWidth="6" />
        <path
          d="M385 85 H460"
          stroke="#a8cd77"
          strokeWidth="6"
          opacity={point[1]}
        />
        <text x="150" y="164" textAnchor="middle">
          Вход
        </text>
        <text x="350" y="164" textAnchor="middle">
          Анализатор · {number(point[0])}°
        </text>
      </svg>
    );
  if (e.id === "oscillator") {
    const x = 260 + point[1] * 75;
    return (
      <svg
        viewBox="0 0 500 120"
        className="mini-scene"
        role="img"
        aria-label="Пружинный осциллятор"
      >
        <path d="M260 12V92" stroke="#a8cd77" strokeDasharray="4 4" />
        <text x="260" y="110" textAnchor="middle">
          0
        </text>
        <path d="M45 15 V95 M45 60 H70" stroke="#737387" fill="none" />
        <path
          d={Array.from(
            { length: 18 },
            (_, i) =>
              `${i ? "L" : "M"}${70 + ((x - 90) * i) / 17},${i === 0 || i === 17 ? 60 : i % 2 ? 40 : 80}`,
          ).join(" ")}
          stroke="#ff729c"
          strokeWidth="2"
          fill="none"
        />
        <rect
          x={x - 20}
          y="38"
          width="40"
          height="44"
          rx="6"
          fill="#1b1c2a"
          stroke="#ff729c"
        />
        <text x="490" y="110" textAnchor="end">
          t = {number(point[0])} с · m = {p.mass} кг
        </text>
      </svg>
    );
  }
  if (["interference", "diffraction", "rings", "film"].includes(e.id))
    return <OpticalStrip data={data} label={e.xLabel} />;
  return null;
}

// A finite display cannot resolve all fine fringes. Preserve each column's
// peak from the same dense samples as the plot; never decimate by a stride.
export function peakProfile(data: Point[], columns = 501) {
  const size = Math.min(columns, data.length);
  const peaks = new Float64Array(size);
  for (let i = 0; i < data.length; ++i) {
    const end = data.length - 1;
    const distance = Math.round(
      (Math.min(i, end - i) * (size - 1)) / (end || 1),
    );
    const k = i <= end / 2 ? distance : size - 1 - distance;
    peaks[k] = Math.max(peaks[k], data[i][1]);
  }
  return peaks;
}

function OpticalStrip({ data, label }: { data: Point[]; label: string }) {
  const id = useId();
  const peaks = useMemo(() => peakProfile(data), [data]);
  return (
    <svg
      viewBox="0 0 500 75"
      className="mini-scene"
      role="img"
      aria-label={
        label +
        ". Яркость полосы показывает корень из максимума относительной интенсивности в каждом столбце."
      }
    >
      <defs>
        <linearGradient id={id}>
          {Array.from(peaks, (v, i) => (
            <stop
              key={i}
              offset={i / (peaks.length - 1)}
              stopColor="var(--plot-main, #ff729c)"
              stopOpacity={Math.sqrt(v)}
            />
          ))}
        </linearGradient>
      </defs>
      <rect width="500" height="65" fill={"url(#" + id + ")"} />
    </svg>
  );
}
