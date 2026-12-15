import { useEffect, useId, useRef, useState } from "react";
import { MathBlock } from "./MathBlock";
export function MotionScene({
  kind,
}: {
  kind: "lorentz" | "flux" | "wave" | "beats";
}) {
  const [time, setTime] = useState(0),
    [running, setRunning] = useState(
      () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  const [parameter, setParameter] = useState(kind === "beats" ? 1.1 : 1),
    [angle, setAngle] = useState(0.5),
    [view, setView] = useState<"3d" | "2d">("3d");
  const arrowId = useId();
  const drag = useRef<number | null>(null);
  useEffect(() => {
    if (!running) return;
    let raf = 0,
      prev = performance.now();
    const tick = (now: number) => {
      setTime((t) => t + Math.max(0, Math.min(0.05, (now - prev) / 1000)));
      prev = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLButtonElement ||
        e.target instanceof HTMLSelectElement ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        setRunning((r) => !r);
      }
      if (e.code === "KeyR") setTime(0);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const project = (x: number, y: number, z: number): [number, number] =>
    view === "2d"
      ? [360 + x * 64, 196 - y * 64]
      : [
          360 + (x * Math.cos(angle) - z * Math.sin(angle)) * 60,
          194 - y * 55 + (x * Math.sin(angle) + z * Math.cos(angle)) * 20,
        ];
  const path = (points: number[][]) =>
    points
      .map((p, i) => `${i ? "L" : "M"}${project(p[0], p[1], p[2]).join(",")}`)
      .join(" ");
  const vector = (a: number[], b: number[], color: string, label?: string) => {
    const p = project(...(a as [number, number, number])),
      q = project(...(b as [number, number, number]));
    if (Math.hypot(...b.map((v, i) => v - a[i])) < 1e-8) return null;
    // In the xy view a z component projects to a point. Use a dot or
    // cross instead of a zero-length arrow that appears to lie along x.
    if (view === "2d" && Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.01) {
      const dz = b[2] - a[2];
      if (Math.abs(dz) < 0.025) return null;
      const r = Math.min(7, 7 * Math.sqrt(Math.abs(dz)));
      return (
        <g
          transform={"translate(" + p[0] + " " + p[1] + ")"}
          stroke={color}
          strokeWidth="1.7"
          fill="none"
        >
          <circle r={r} />
          {dz > 0 ? (
            <circle r={r * 0.28} stroke="none" fill={color} />
          ) : (
            <path
              d={
                "M" +
                -r * 0.7 +
                " " +
                -r * 0.7 +
                "l" +
                r * 1.4 +
                " " +
                r * 1.4 +
                " M" +
                -r * 0.7 +
                " " +
                r * 0.7 +
                "l" +
                r * 1.4 +
                " " +
                -r * 1.4
              }
            />
          )}
          {label && (
            <text x="12" y="-10" stroke="none" fill={color}>
              {label}
            </text>
          )}
        </g>
      );
    }
    return (
      <g>
        <path
          d={`M${p} L${q}`}
          stroke={color}
          strokeWidth="3"
          markerEnd={"url(#" + arrowId + ")"}
        />
        {label && (
          <text x={q[0] + 8} y={q[1] - 7} fill={color}>
            {label}
          </text>
        )}
      </g>
    );
  };
  const phase = time * 0.8,
    loopAngle = phase;
  const loop = Array.from({ length: 65 }, (_, i) => {
    const a = (i / 64) * 2 * Math.PI;
    return [
      Math.cos(a) * 1.4 * Math.cos(loopAngle),
      Math.sin(a) * 1.4,
      Math.cos(a) * 1.4 * Math.sin(loopAngle),
    ];
  });
  // Repeat the flight through the visible volume; the head and vectors share a clock.
  const flightTime = time % 10;
  const trajectory = Array.from({ length: 160 }, (_, i) => {
    const t = (i / 159) * flightTime,
      a = parameter * t * 2;
    return [
      parameter * Math.sin(a),
      parameter * (Math.cos(a) - 1),
      t * 0.35 - 1.8,
    ];
  });
  const position = trajectory.at(-1)!;
  const caption = {
    lorentz:
      "Однородное B направлено вдоль оси z. Магнитная сила поворачивает поперечную скорость; продольная скорость постоянна. Масштабы условные.",
    flux: "Угол отсчитывается между нормалью к рамке и B. Цвет меняется со знаком потока. Вращение рамки требует внешнего привода.",
    wave: "Розовым показано E, зелёным — B. Масштабы нормированы отдельно. Это значения полей, а не траектория луча. Свет распространяется вдоль x.",
    beats:
      "Две волны одинаковой амплитуды, но близких частот. Нижняя линия — их сумма; время и частоты в условных единицах.",
  }[kind];
  return (
    <div className="motion-scene">
      <div className="motion-toolbar">
        <button className="button" onClick={() => setRunning((v) => !v)}>
          {running ? "Пауза" : "Запустить"}
        </button>
        <button className="button" onClick={() => setTime(0)}>
          С начала
        </button>
        {kind !== "beats" && (
          <div className="segmented">
            {(["3d", "2d"] as const).map((v) => (
              <button
                key={v}
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                {v.toUpperCase()}
              </button>
            ))}
          </div>
        )}
        {kind === "lorentz" && (
          <button
            className="button"
            onClick={() => {
              setParameter((p) => -p);
              setTime(0);
            }}
          >
            Заряд: {parameter > 0 ? "+q" : "−q"}
          </button>
        )}
        {kind === "beats" && (
          <label>
            Вторая частота: {parameter.toFixed(2)}
            <input
              aria-label="Вторая частота"
              type="range"
              min="1"
              max="1.4"
              step=".01"
              value={parameter}
              onChange={(e) => setParameter(+e.target.value)}
            />
          </label>
        )}
      </div>
      <svg
        className="motion-visual"
        viewBox="0 0 720 400"
        role="img"
        aria-label={caption}
        onPointerDown={(e) => {
          if (view === "2d" || kind === "beats") return;
          drag.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current !== null) {
            setAngle((a) => a + (e.clientX - drag.current!) * 0.008);
            drag.current = e.clientX;
          }
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <defs>
          <marker
            id={arrowId}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M0 0L10 5L0 10z" fill="context-stroke" />
          </marker>
        </defs>
        {kind !== "beats" && (
          <>
            {vector([-3, 0, 0], [3.4, 0, 0], "#697081", "x")}
            {vector([0, -2, 0], [0, 2, 0], "#697081", "y")}
            {view === "3d" && vector([0, 0, -2.5], [0, 0, 2.8], "#697081", "z")}
          </>
        )}
        {kind === "lorentz" && (
          <>
            <path
              d={path(trajectory)}
              fill="none"
              stroke="#ff729c"
              strokeWidth="3"
            />
            {vector([2, -1, -2], [2, -1, 2], "#a8cd77", "B")}
            {vector(
              position,
              [
                position[0] -
                  parameter * 0.7 * Math.sin(parameter * flightTime * 2),
                position[1] -
                  parameter * 0.7 * Math.cos(parameter * flightTime * 2),
                position[2],
              ],
              "#ffa443",
              "F",
            )}
            {vector(
              position,
              [
                position[0] + 0.7 * Math.cos(parameter * flightTime * 2),
                position[1] - 0.7 * Math.sin(parameter * flightTime * 2),
                position[2] + 0.12,
              ],
              "#91bcff",
              "v",
            )}
            <circle
              cx={project(...(position as [number, number, number]))[0]}
              cy={project(...(position as [number, number, number]))[1]}
              r="7"
              fill="#eeeff4"
            />
          </>
        )}
        {kind === "flux" && (
          <>
            {[-1, 0, 1].map((y) => (
              <g key={y}>
                {vector(
                  [2.5, y, 1.5],
                  [-2.5, y, 1.5],
                  "#7c9949",
                  y === 1 ? "B" : undefined,
                )}
              </g>
            ))}
            <path
              d={path(loop)}
              fill={Math.sin(loopAngle) > 0 ? "#ff729c28" : "#a8cd7728"}
              stroke="#ff729c"
              strokeWidth="4"
            />
            {vector(
              [0, 0, 0],
              [-Math.sin(loopAngle) * 1.8, 0, Math.cos(loopAngle) * 1.8],
              "#ffa443",
              "n",
            )}
            <text x="25" y="365" fill="#ddd">
              Φ / (BS) = {Math.sin(loopAngle).toFixed(2)}
            </text>
          </>
        )}
        {kind === "wave" && (
          <>
            {[0, 1].map((axis) => (
              <g key={axis}>
                {(axis === 0 || view === "3d") && (
                  <path
                    d={path(
                      Array.from({ length: 151 }, (_, i) => {
                        const x = -3 + i / 25,
                          a = Math.cos(x * 3 - time * 2);
                        return axis === 0 ? [x, a, 0] : [x, 0, a];
                      }),
                    )}
                    fill="none"
                    stroke={axis === 0 ? "#ff729c" : "#a8cd77"}
                    strokeWidth="3"
                  />
                )}
                {Array.from({ length: 25 }, (_, i) => {
                  const x = -3 + i / 4,
                    a = Math.cos(x * 3 - time * 2);
                  return (
                    <g key={i}>
                      {vector(
                        [x, 0, 0],
                        axis === 0 ? [x, a, 0] : [x, 0, a],
                        axis === 0 ? "#ff729c80" : "#a8cd7780",
                      )}
                    </g>
                  );
                })}
              </g>
            ))}
            <text x="30" y="365" fill="#ff729c">
              Eᵧ
            </text>
            <text x="80" y="365" fill="#a8cd77">
              Bz
            </text>
            <text x="150" y="365" fill="#aaa">
              {view === "2d" ? "⊙ к нам · ⊗ от нас" : "Перетащите для поворота"}
            </text>
          </>
        )}
        {kind === "beats" &&
          [0, 1, 2].map((row) => (
            <g key={row}>
              <path d={`M30 ${80 + row * 110}H690`} stroke="#444" />
              <path
                d={Array.from({ length: 660 }, (_, i) => {
                  const t = i / 40 - time,
                    y =
                      row === 0
                        ? Math.sin(t * 2 * Math.PI)
                        : row === 1
                          ? Math.sin(parameter * t * 2 * Math.PI)
                          : (Math.sin(t * 2 * Math.PI) +
                              Math.sin(parameter * t * 2 * Math.PI)) /
                            2;
                  return `${i ? "L" : "M"}${30 + i},${80 + row * 110 - y * 38}`;
                }).join(" ")}
                stroke={["#ff729c", "#a8cd77", "#ffad4c"][row]}
                strokeWidth="2"
                fill="none"
              />
              <text x="30" y={30 + row * 110} fill="#ddd">
                {
                  [
                    "f₁ = 1",
                    `f₂ = ${parameter.toFixed(2)}`,
                    "Сумма (масштаб по вертикали ×½)",
                  ][row]
                }
              </text>
            </g>
          ))}
      </svg>
      <MathBlock
        value={
          {
            lorentz: String.raw`\mathbf F_B=q\mathbf v\times\mathbf B;\quad\mathbf F_B\cdot\mathbf v=0`,
            flux: String.raw`\Phi=BS\cos\theta`,
            wave: String.raw`\mathbf E\perp\mathbf B;\quad\mathbf S=\frac{\mathbf E\times\mathbf B}{\mu_0}`,
            beats: String.raw`f_{\mathrm{beat}}=|f_2-f_1|`,
          }[kind]
        }
      />
      <p className="motion-caption">
        {caption}
        {view === "2d" && (kind === "lorentz" || kind === "flux")
          ? " Вид вдоль оси z. Точка в круге направлена к нам, крест — от нас."
          : ""}
      </p>
    </div>
  );
}
