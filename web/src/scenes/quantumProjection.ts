import { config } from "../physics/doubleSlit";
import { floorPosition, planeProjection, type Camera } from "./projection";
import type { Point } from "../scenes/types";

const { nx, ny, width, height } = config;
const dx = width / nx,
  dy = height / ny;

export function flatScale(w: number, h: number) {
  // The mesh has a sample at -L/2 but none at +L/2. Keep the half-cell
  // just outside the negative edge visible and the origin at the centre.
  return Math.min(w / (width + dx), h / (height + dy));
}

export function surfaceGridPoint(
  px: number,
  py: number,
  w: number,
  h: number,
  camera: Camera,
  flat: boolean,
) {
  if (!(w > 0 && h > 0)) return null;
  const unit = flatScale(w, h);
  const [x, y] = flat
    ? [(px - w / 2) / unit, (h / 2 - py) / unit]
    : floorPosition(px, py, w, h, camera);
  const i = (x + width / 2) / dx,
    j = (y + height / 2) / dy;
  if (i < -0.5 || i >= nx - 0.5 || j < -0.5 || j >= ny - 0.5) return null;
  return { x: i, y: j };
}

export function surfaceProjection(
  w: number,
  h: number,
  camera: Camera,
  flat: boolean,
) {
  const unit = flatScale(w, h);
  const project = flat
    ? (x: number, y: number): Point => [w / 2 + unit * x, h / 2 - unit * y]
    : planeProjection(w, h, 1, camera);
  // One texel per solver sample. Row j=0 is at y=-4. Centre the texel at
  // the sample, including when a brush or slit spans a fraction of a cell.
  const [x0, y0] = project(-width / 2, -height / 2);
  const [x1, y1] = project(-width / 2 + dx, -height / 2);
  const [x2, y2] = project(-width / 2, -height / 2 + dy);
  const ax = x1 - x0,
    ay = y1 - y0,
    bx = x2 - x0,
    by = y2 - y0;
  const transform: [number, number, number, number, number, number] = [
    ax,
    ay,
    bx,
    by,
    x0 - (ax + bx) / 2,
    y0 - (ay + by) / 2,
  ];
  const sample = (i: number, j: number): Point => [
    x0 + ax * i + bx * j,
    y0 + ay * i + by * j,
  ];
  return { project, sample, transform };
}

// Use every sample, even for narrow, rapidly oscillating reflected packets.
// Height is linear. Reduce it only if a tall peak would extend above the
// plot, and expose that change of scale to the viewer.
export function densitySurface(
  w: number,
  h: number,
  camera: Camera,
  density: Float32Array,
  heightPerDensity = 0.23,
) {
  const { project, sample } = surfaceProjection(w, h, camera, false);
  const unit = project(0, 0)[1] - project(0, 0, heightPerDensity * h)[1];
  const x = new Float32Array(nx * ny),
    y = new Float32Array(nx * ny);
  let scale = 1;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      [x[k], y[k]] = sample(i, j);
      const rise = density[k] * unit;
      if (rise > 0) scale = Math.min(scale, (y[k] - h * 0.05) / rise);
    }
  for (let k = 0; k < x.length; k++) y[k] -= density[k] * unit * scale;
  return { x, y, scale };
}

export const densityBrightness = (rho: number) =>
  Math.sqrt(Math.max(0, Math.min(1, rho / 2)));
