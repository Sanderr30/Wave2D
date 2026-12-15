import { useEffect, useRef, useState } from "react";
import { config } from "../physics/doubleSlit";
import { defaultCamera, rotateCamera, type Camera } from "../scenes/projection";
import {
  densityBrightness,
  densitySurface,
  surfaceGridPoint,
  surfaceProjection,
} from "../scenes/quantumProjection";
export { surfaceGridPoint } from "../scenes/quantumProjection";

const initialCamera = { ...defaultCamera, elevation: 0.68 };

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
    ctx.fillStyle = "#0d0e14";
    ctx.fillRect(0, 0, w, h);
    if (!w || !h) return;
    const { nx, ny } = config;
    const { project, sample, transform } = surfaceProjection(
      w,
      h,
      camera,
      flat,
    );
    const image = document.createElement("canvas");
    image.width = nx;
    image.height = ny;
    const brush = image.getContext("2d")!,
      data = brush.createImageData(nx, ny);
    for (let k = 0; k < nx * ny; k++) {
      const v = densityBrightness(p.density?.[k] ?? 0);
      const wall = p.potential[k] / config.barrierHeight;
      data.data[k * 4] = 16 + v * 239 + wall * 191;
      data.data[k * 4 + 1] = 17 + v * 97 + wall * 104;
      data.data[k * 4 + 2] = 24 + v * 132 + wall * 17;
      data.data[k * 4 + 3] = 255;
    }
    brush.putImageData(data, 0, 0);
    ctx.save();
    ctx.transform(...transform);
    ctx.drawImage(image, 0, 0);
    ctx.restore();

    // The reference grid has a pitch of two in physical coordinates.
    ctx.beginPath();
    for (let x = -6; x <= 6; x += 2) {
      ctx.moveTo(...project(x, -4));
      ctx.lineTo(...project(x, 4));
    }
    for (let y = -4; y <= 4; y += 2) {
      ctx.moveTo(...project(-6, y));
      ctx.lineTo(...project(6, y));
    }
    ctx.strokeStyle = "#ff9aba2b";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Trace finite barriers on both views, including low potentials.
    ctx.strokeStyle = "#ffa443";
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (!p.potential[k]) continue;
        const a = i - 0.5,
          b = j - 0.5;
        if (i === 0 || !p.potential[k - 1]) {
          ctx.moveTo(...sample(a, b));
          ctx.lineTo(...sample(a, b + 1));
        }
        if (i === nx - 1 || !p.potential[k + 1]) {
          ctx.moveTo(...sample(a + 1, b));
          ctx.lineTo(...sample(a + 1, b + 1));
        }
        if (j === 0 || !p.potential[k - nx]) {
          ctx.moveTo(...sample(a, b));
          ctx.lineTo(...sample(a + 1, b));
        }
        if (j === ny - 1 || !p.potential[k + nx]) {
          ctx.moveTo(...sample(a, b + 1));
          ctx.lineTo(...sample(a + 1, b + 1));
        }
      }
    ctx.stroke();

    if (!flat && p.density) {
      const { x, y, scale } = densitySurface(w, h, camera, p.density);
      const rho = p.density;
      const palette = Array.from({ length: 256 }, (_, i) => {
        const v = i / 255;
        return (
          "rgb(" +
          Math.round(52 + v * 203) +
          " " +
          Math.round(31 + v * 83) +
          " " +
          Math.round(49 + v * 107) +
          ")"
        );
      });
      // Traverse from the back to the front of the projected grid.
      const forwardX = transform[1] >= 0,
        forwardY = transform[3] >= 0;
      ctx.strokeStyle = "#ff9aba44";
      ctx.lineWidth = 0.55;
      for (let row = 0; row < ny - 1; row++) {
        const j = forwardY ? row : ny - 2 - row;
        for (let col = 0; col < nx - 1; col++) {
          const i = forwardX ? col : nx - 2 - col;
          const a = j * nx + i,
            b = a + 1,
            c = b + nx,
            d = a + nx;
          if (Math.max(rho[a], rho[b], rho[c], rho[d]) < 0.0002) continue;
          const v = densityBrightness((rho[a] + rho[b] + rho[c] + rho[d]) / 4);
          ctx.beginPath();
          ctx.moveTo(x[a], y[a]);
          ctx.lineTo(x[b], y[b]);
          ctx.lineTo(x[c], y[c]);
          ctx.lineTo(x[d], y[d]);
          ctx.closePath();
          ctx.fillStyle = palette[Math.round(255 * v)];
          ctx.fill();
          if (i % 4 === 0 || j % 2 === 0) ctx.stroke();
        }
      }
      if (scale < 1) {
        ctx.fillStyle = "#eeeff4";
        ctx.font = '13px "JetBrains Mono Variable", monospace';
        ctx.fillText(
          "Высота × " + scale.toPrecision(2).replace(".", ","),
          12,
          h - 12,
        );
      }
    }
    ctx.fillStyle = "#bec3d0";
    ctx.font = '13px "JetBrains Mono Variable", monospace';
    for (const [label, x, y] of [
      ["x", 5.8, 0],
      ["y", 0, 3.7],
    ] as const) {
      const pt = project(x, y);
      ctx.fillText(
        label,
        Math.min(w - 12, pt[0] + (label === "x" ? 5 : 10)),
        Math.max(14, pt[1]),
      );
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
    [camera, setCamera] = useState(initialCamera);
  return (
    <div className="quantum-surface">
      <div className="surface-toolbar">
        <div className="segmented" role="group" aria-label="Вид графика">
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
        {view !== "2d" && (
          <>
            <div
              className="segmented"
              role="group"
              aria-label="Действие на 3D-графике"
            >
              <button
                aria-pressed={tool === "draw"}
                onClick={() => setTool("draw")}
              >
                Рисовать
              </button>
              <button
                aria-pressed={tool === "rotate"}
                onClick={() => setTool("rotate")}
              >
                Вращать
              </button>
            </div>
            <button
              className="button ghost"
              onClick={() => setCamera(initialCamera)}
            >
              Исходный ракурс
            </button>
          </>
        )}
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
      <div className="surface-legend">
        <span>Плотность вероятности |ψ|²</span>
        <span>Потенциал V</span>
      </div>
    </div>
  );
}
