import { useEffect, useRef, useState } from "react";
import { config } from "../physics/doubleSlit";
import {
  defaultCamera,
  floorPosition,
  planeProjection,
  rotateCamera,
  type Camera,
} from "../scenes/projection";
export function surfaceGridPoint(
  px: number,
  py: number,
  w: number,
  h: number,
  camera: Camera,
  flat: boolean,
) {
  const [x, y] = flat
    ? [-6 + (px / w) * 12, 4 - (py / h) * 8]
    : floorPosition(px, py, w, h, camera);
  if (x < -6 || x >= 6 || y < -4 || y >= 4) return null;
  return { x: ((x + 6) / 12) * config.nx, y: ((y + 4) / 8) * config.ny };
}
type Props = {
  density?: Float32Array;
  potential: Float32Array;
  revision: number;
  disabled: boolean;
  onStart: () => void;
  onDraw: (p: { x: number; y: number }) => void;
  onEnd: () => void;
};
function Surface({
  flat,
  camera,
  onCamera,
  tool,
  ...p
}: Props & {
  flat: boolean;
  camera: Camera;
  onCamera: (c: Camera) => void;
  tool: "draw" | "rotate";
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    drag = useRef<{ x: number; y: number; paint: boolean } | null>(null);
  const [size, setSize] = useState({ w: 640, h: 400 });
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([e]) =>
      setSize({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { w, h } = size,
      dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#11141c";
    ctx.fillRect(0, 0, w, h);
    const color = (rho: number, wall: number) => {
      const v = Math.min(1, Math.sqrt(Math.max(0, rho)));
      return `rgb(${18 + v * 143 + wall * 55} ${20 + v * 116 + wall * 42} ${28 + v * 215})`;
    };
    if (flat) {
      const image = document.createElement("canvas");
      image.width = config.nx;
      image.height = config.ny;
      const c = image.getContext("2d")!,
        data = c.createImageData(config.nx, config.ny);
      for (let y = 0; y < config.ny; y++)
        for (let x = 0; x < config.nx; x++) {
          const index = y * config.nx + x,
            target = ((config.ny - 1 - y) * config.nx + x) * 4,
            v = Math.min(1, Math.sqrt(Math.max(0, p.density?.[index] ?? 0))),
            wall = p.potential[index] / 600;
          data.data.set(
            [
              18 + v * 143 + wall * 55,
              20 + v * 116 + wall * 42,
              28 + v * 215,
              255,
            ],
            target,
          );
        }
      c.putImageData(data, 0, 0);
      ctx.drawImage(image, 0, 0, w, h);
      // A low barrier is hard to distinguish from the background on the
      // shared 0…600 colour scale. Trace the boundary of its actual cells.
      const { nx, ny } = config;
      const dx = w / nx,
        dy = h / ny;
      ctx.strokeStyle = "#e7bb72";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const index = j * nx + i;
          if (!p.potential[index]) continue;
          const x = i * dx,
            y = (ny - j - 1) * dy;
          if (i === 0 || !p.potential[index - 1]) {
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + dy);
          }
          if (i === nx - 1 || !p.potential[index + 1]) {
            ctx.moveTo(x + dx, y);
            ctx.lineTo(x + dx, y + dy);
          }
          if (j === 0 || !p.potential[index - nx]) {
            ctx.moveTo(x, y + dy);
            ctx.lineTo(x + dx, y + dy);
          }
          if (j === ny - 1 || !p.potential[index + nx]) {
            ctx.moveTo(x, y);
            ctx.lineTo(x + dx, y);
          }
        }
      }
      ctx.stroke();
    } else {
      const project = planeProjection(w, h, 1, camera),
        cells: {
          points: [number, number][];
          depth: number;
          rho: number;
          wall: number;
        }[] = [];
      const poly = (points: [number, number][]) => {
        ctx.beginPath();
        points.forEach(([x, y], i) =>
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y),
        );
        ctx.closePath();
      };
      for (let j = 0; j < config.ny; j += 2)
        for (let i = 0; i < config.nx; i += 4) {
          const x = -6 + (i / config.nx) * 12,
            y = -4 + (j / config.ny) * 8,
            dx = (4 / config.nx) * 12,
            dy = (2 / config.ny) * 8,
            index = j * config.nx + i,
            rho = p.density?.[index] ?? 0;
          let wall = 0;
          for (let b = 0; b < 2; b++)
            for (let a = 0; a < 4; a++)
              wall = Math.max(
                wall,
                p.potential[(j + b) * config.nx + i + a] / 600,
              );
          cells.push({
            points: [
              project(x, y),
              project(x + dx, y),
              project(x + dx, y + dy),
              project(x, y + dy),
            ],
            depth: project(x + dx / 2, y + dy / 2)[1],
            rho,
            wall,
          });
        }
      for (const cell of cells) {
        poly(cell.points);
        ctx.fillStyle = color(cell.rho, cell.wall);
        ctx.fill();
      }
      // Density height is linear and uses a fixed scale, independent of frame maxima.
      const mesh = [];
      for (let j = 0; j < config.ny - 2; j += 2)
        for (let i = 0; i < config.nx - 4; i += 4) {
          const points: [number, number][] = [];
          for (const [a, b] of [
            [0, 0],
            [4, 0],
            [4, 2],
            [0, 2],
          ]) {
            const rho = p.density?.[(j + b) * config.nx + i + a] ?? 0;
            points.push(
              project(
                -6 + ((i + a) / config.nx) * 12,
                -4 + ((j + b) / config.ny) * 8,
                rho * h * 0.85,
              ),
            );
          }
          mesh.push({
            points,
            depth: project(
              -6 + (i / config.nx) * 12,
              -4 + (j / config.ny) * 8,
            )[1],
            rho: p.density?.[j * config.nx + i] ?? 0,
          });
        }
      mesh.sort((a, b) => a.depth - b.depth);
      for (const cell of mesh) {
        if (cell.rho < 0.0002) continue;
        poly(cell.points);
        ctx.fillStyle = color(cell.rho, 0);
        ctx.fill();
        ctx.strokeStyle = "#c4b6ff55";
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
      ctx.fillStyle = "#bec3d0";
      ctx.font = "13px sans-serif";
      for (const [label, x, y] of [
        ["x", 5.8, -4],
        ["y", -6, 3.7],
      ] as const) {
        const pt = project(x, y);
        ctx.fillText(label, pt[0] + 8, pt[1] + 12);
      }
    }
  }, [p.density, p.potential, p.revision, size, camera, flat]);
  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return surfaceGridPoint(
      e.clientX - b.left,
      e.clientY - b.top,
      b.width,
      b.height,
      camera,
      flat,
    );
  };
  const end = () => {
    if (drag.current?.paint) p.onEnd();
    drag.current = null;
  };
  return (
    <canvas
      ref={ref}
      className="surface-canvas"
      aria-label={
        flat
          ? "Плотность вероятности, вид сверху"
          : "Трёхмерный график плотности вероятности"
      }
      onPointerDown={(e) => {
        if (p.disabled || e.button !== 0) return;
        const paint = tool === "draw";
        if (paint && !point(e)) return;
        drag.current = { x: e.clientX, y: e.clientY, paint };
        e.currentTarget.setPointerCapture(e.pointerId);
        if (paint) {
          p.onStart();
          p.onDraw(point(e)!);
        }
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        if (d.paint) {
          const next = point(e);
          if (next) p.onDraw(next);
        } else if (!flat) {
          onCamera(
            rotateCamera(
              camera,
              (e.clientX - d.x) / size.w,
              (e.clientY - d.y) / size.h,
            ),
          );
        }
        drag.current = { ...d, x: e.clientX, y: e.clientY };
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    />
  );
}
export function QuantumSurface(props: Props) {
  const [view, setView] = useState<"3d" | "2d" | "both">("3d"),
    [tool, setTool] = useState<"draw" | "rotate">("draw"),
    [camera, setCamera] = useState(defaultCamera);
  return (
    <div className="quantum-surface">
      <div className="surface-toolbar">
        <div className="segmented">
          {(["3d", "2d", "both"] as const).map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {v === "both" ? "Оба вида" : v.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="segmented">
          <button
            aria-pressed={tool === "draw"}
            onClick={() => setTool("draw")}
          >
            Рисовать
          </button>
          <button
            aria-pressed={tool === "rotate"}
            disabled={view === "2d"}
            onClick={() => setTool("rotate")}
          >
            Вращать
          </button>
        </div>
        <button
          className="button ghost"
          onClick={() => setCamera(defaultCamera)}
        >
          Исходный ракурс
        </button>
      </div>
      <div className={`surface-views ${view === "both" ? "dual-view" : ""}`}>
        {view !== "2d" && (
          <Surface
            {...props}
            flat={false}
            camera={camera}
            onCamera={setCamera}
            tool={tool}
          />
        )}{" "}
        {view !== "3d" && (
          <Surface
            {...props}
            flat
            camera={camera}
            onCamera={setCamera}
            tool="draw"
          />
        )}
      </div>
      <p className="surface-note">
        Высота — плотность вероятности, а не третья координата. Охристый —
        потенциал на плоскости. Оба вида показывают одно состояние.
      </p>
    </div>
  );
}
