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
  onSelect,
}: {
  data: Point[];
  comparison?: Point[];
  experiment: Experiment;
  parameters: Parameters;
  cursor?: number;
  onSelect?: (cursor: number) => void;
}) {
  const id = useId();
  const [small, setSmall] = useState(
    () => window.matchMedia?.("(max-width: 650px)").matches ?? false,
  );
  useEffect(() => {
    const media = window.matchMedia?.("(max-width: 650px)");
    if (!media) return;
    const change = () => setSmall(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  const width = small ? 360 : 700;
  const xTicks = small ? 3 : 5;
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
      low = symmetric ? -Math.max(-bottom, top) : bottom,
      high = symmetric ? -low : top,
      span = high - low || 1;
    const minY = low - span * 0.07,
      maxY = high + span * 0.12;
    const x = (v: number) =>
        65 + ((v - minX) / (maxX - minX || 1)) * (width - 110),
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
  }, [data, comparison, width, minYBound, maxYBound]);
  const markers =
    e.id === "quantum-oscillator"
      ? [-1, 1].map((sign) => sign * Math.sqrt((2 * p.state + 1) / p.omega))
      : e.id === "coherent-oscillator"
        ? [coherentState(p).x]
        : [];
  const selected =
    data[Math.min(data.length - 1, Math.round(cursor * (data.length - 1)))];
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
                  Math.max(0, Math.min(1, (local.x - 65) / (width - 110))) *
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
            <stop offset="0" stopColor="#a59aff" stopOpacity=".23" />
            <stop offset="1" stopColor="#a59aff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = low + ((high - low || 1) * i) / 4;
          return (
            <g key={i}>
              <line
                x1="65"
                x2={width - 45}
                y1={y(v)}
                y2={y(v)}
                className="plot-gridline"
              />
              <text x="52" y={y(v) + 4} textAnchor="end">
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
        <text x={small ? 10 : 65} y="18" className="axis-label">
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
              stroke="#e7b76b"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
            <text
              x={x(position)}
              y="29"
              textAnchor="middle"
              style={{ fill: "#e7b76b" }}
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
          stroke="#aaa0ff"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeDasharray={e.id === "spectrum" ? "4 5" : undefined}
        />
        {e.id === "spectrum" &&
          data.map(([a, b]) => (
            <circle key={a} cx={x(a)} cy={y(b)} r="5" fill="#aaa0ff" />
          ))}
        {comparison && (
          <path
            data-series="saved"
            d={savedCurve}
            fill="none"
            stroke="#69ceb1"
            strokeWidth="2"
            strokeDasharray="5 5"
          />
        )}
        <line
          x1={x(selected[0])}
          x2={x(selected[0])}
          y1="35"
          y2="280"
          stroke="#b4afcc"
          opacity=".4"
          strokeDasharray="3 4"
        />
        <circle
          cx={x(selected[0])}
          cy={y(selected[1])}
          r="5"
          fill="#e6e2ff"
          stroke="#8f7cf8"
          strokeWidth="3"
        />
      </svg>
    </div>
  );
}
export function MiniScene({
  experiment: e,
  parameters: p,
  point,
}: {
  experiment: Experiment;
  parameters: Parameters;
  point: Point;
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
        <g fill="none" stroke="#847f9f">
          <circle cx="136" cy="86" r="56" fill="#262438" />
          <ellipse cx="136" cy="86" rx="56" ry="15.68" strokeDasharray="4 3" />
          <path d="M66 86h140M136 17v139" />
        </g>
        <path
          d={"M136 86 L" + u + " " + v}
          stroke="#76e2cb"
          strokeWidth="3"
          strokeDasharray={0.96 * y - 0.28 * z > 0 ? "4 3" : undefined}
        />
        <circle cx={u} cy={v} r="5" fill="#76e2cb" />
        <g fill="#c5c2df" fontSize="16">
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
        <rect x="290" y="65" width="172" height="22" rx="2" fill="#b09bff" />
        <rect
          x="290"
          y="65"
          width={172 * point[1]}
          height="22"
          rx="2"
          fill="#76e2cb"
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
        aria-label="Оси поляризатора и анализатора"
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
          fill="#aaa0ff0c"
          stroke="#aaa0ff"
        />
        <ellipse
          cx="350"
          cy="85"
          rx="33"
          ry="64"
          fill="#69ceb10c"
          stroke="#69ceb1"
        />
        <line
          x1="150"
          y1="33"
          x2="150"
          y2="137"
          stroke="#aaa0ff"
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
            stroke="#a9a0b7"
            opacity={(1 - p.degree) * 0.6}
          />
        ))}
        <g transform={`translate(350 85) rotate(${point[0]})`}>
          <line y1="-52" y2="52" stroke="#69ceb1" strokeWidth="3" />
        </g>
        <path d="M183 85 H315" stroke="#b5aaff" strokeWidth="6" />
        <path
          d="M385 85 H460"
          stroke="#69ceb1"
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
        <path d="M260 12V92" stroke="#69ceb1" strokeDasharray="4 4" />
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
          stroke="#a99cff"
          strokeWidth="2"
          fill="none"
        />
        <rect
          x={x - 20}
          y="38"
          width="40"
          height="44"
          rx="6"
          fill="#252333"
          stroke="#ada0ff"
        />
        <text x="490" y="110" textAnchor="end">
          t = {number(point[0])} с · m = {p.mass} кг
        </text>
      </svg>
    );
  }
  if (["interference", "diffraction", "rings", "film"].includes(e.id))
    return (
      <svg
        viewBox="0 0 500 75"
        className="mini-scene"
        role="img"
        aria-label="Распределение интенсивности на экране"
      >
        {Array.from({ length: 300 }, (_, i) => {
          const [a, b] = e.domain(p),
            xx = a + ((b - a) * i) / 299,
            intensity = Math.max(0, e.value(xx, p));
          return (
            <rect
              key={i}
              x={(i * 500) / 300}
              y="0"
              width="2"
              height="65"
              fill="#aaa0ff"
              opacity={Math.sqrt(intensity)}
            />
          );
        })}
      </svg>
    );
  return null;
}
