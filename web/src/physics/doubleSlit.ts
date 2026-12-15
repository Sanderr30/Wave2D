import { fft } from "./fft.ts";

// Adapted from sandbox/wave2d.py. A small, fixed-resolution lecture simulation.
export const config = {
  nx: 256,
  ny: 128,
  width: 12,
  height: 8,
  dt: 0.001,
  x0: -3.6,
  sigmaX: 0.5,
  sigmaY: 1.1,
  k: 10,
  barrierWidth: 0.16,
  barrierHeight: 600,
  slitSeparation: 1.5,
  slitWidth: 0.65,
  absorberWidth: 1,
  // Imaginary potential -i W. The old ramp let the outgoing packet wrap
  // through the periodic FFT grid, even with both apertures closed.
  absorberStrength: 160,
  endTime: 1.15,
};

export const slitWidthRange = { min: 0, max: 1.15, step: 0.01 };
export function normalizeSlitWidth(value = config.slitWidth) {
  if (!Number.isFinite(value)) return config.slitWidth;
  const { min, max, step } = slitWidthRange;
  return Number(
    Math.max(
      min,
      Math.min(max, min + Math.round((value - min) / step) * step),
    ).toFixed(2),
  );
}

// Fraction of a grid cell covered by an interval centred at zero. A test of
// the centre alone makes multiple slider settings produce identical slits.
function coverage(offset: number, width: number, step: number) {
  const left = Math.max(offset - step / 2, -width / 2);
  const right = Math.min(offset + step / 2, width / 2);
  return Math.max(0, Math.min(1, (right - left) / step));
}

/** Cell averages of a finite rectangular potential with two equal apertures. */
export function barrierField(slitWidth: number, height = config.barrierHeight) {
  const { nx, ny, width, height: span, slitSeparation, barrierWidth } = config;
  const dx = width / nx,
    dy = span / ny;
  const field = new Float32Array(nx * ny);
  for (let i = 0; i < nx; i++) {
    const fill = coverage(i * dx - width / 2, barrierWidth, dx);
    if (!fill) continue;
    for (let j = 0; j < ny; j++) {
      const offset = Math.abs(j * dy - span / 2) - slitSeparation / 2;
      const opening = coverage(offset, slitWidth, dy);
      field[j * nx + i] = height * fill * (1 - opening);
    }
  }
  return field;
}

export class DoubleSlit {
  re: Float64Array;
  im: Float64Array;
  wall: Uint8Array;
  potential: Float32Array;
  time = 0;
  readonly slitWidth: number;
  private kr: Float64Array;
  private ki: Float64Array;
  private vr: Float64Array;
  private vi: Float64Array;
  private rowRe: Float64Array;
  private rowIm: Float64Array;
  private colRe: Float64Array;
  private colIm: Float64Array;

  constructor(
    options: {
      barrier?: boolean;
      absorb?: boolean;
      slitWidth?: number;
      potential?: Float32Array;
      packet?: { k: number; sigmaX: number; sigmaY: number };
    } = {},
  ) {
    this.slitWidth = normalizeSlitWidth(options.slitWidth);
    const { k, sigmaX, sigmaY } = options.packet ?? config;
    const c = { ...config, k, sigmaX, sigmaY },
      n = c.nx * c.ny;
    if (
      ![c.k, c.sigmaX, c.sigmaY].every(Number.isFinite) ||
      Math.abs(c.k) > 20 ||
      c.sigmaX < 0.25 ||
      c.sigmaX > 1 ||
      c.sigmaY < 0.3 ||
      c.sigmaY > 2
    )
      throw new Error("Invalid initial wave packet");
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
    this.wall = new Uint8Array(n);
    if (
      options.potential &&
      (options.potential.length !== n ||
        options.potential.some((v) => !Number.isFinite(v)))
    )
      throw new Error("Invalid potential field");
    this.potential = options.potential
      ? options.potential.slice()
      : options.barrier === false
        ? new Float32Array(n)
        : barrierField(this.slitWidth);
    this.kr = new Float64Array(n);
    this.ki = new Float64Array(n);
    this.vr = new Float64Array(n);
    this.vi = new Float64Array(n);
    this.rowRe = new Float64Array(c.nx);
    this.rowIm = new Float64Array(c.nx);
    this.colRe = new Float64Array(c.ny);
    this.colIm = new Float64Array(c.ny);
    let norm = 0;
    for (let j = 0; j < c.ny; j++)
      for (let i = 0; i < c.nx; i++) {
        const index = j * c.nx + i;
        const x = -c.width / 2 + (i * c.width) / c.nx;
        const y = -c.height / 2 + (j * c.height) / c.ny;
        const envelope = Math.exp(
          -((x - c.x0) ** 2) / (4 * c.sigmaX ** 2) -
            (y * y) / (4 * c.sigmaY ** 2),
        );
        this.re[index] = envelope * Math.cos(c.k * x);
        this.im[index] = envelope * Math.sin(c.k * x);
        norm += envelope * envelope;
        const v = this.potential[index];
        this.wall[index] = +(v !== 0);
        const ex = Math.max(
          0,
          (Math.abs(x) - c.width / 2 + c.absorberWidth) / c.absorberWidth,
        );
        const ey = Math.max(
          0,
          (Math.abs(y) - c.height / 2 + c.absorberWidth) / c.absorberWidth,
        );
        const damping =
          options.absorb === false
            ? 1
            : Math.exp((-c.absorberStrength * (ex ** 3 + ey ** 3) * c.dt) / 2);
        this.vr[index] = damping * Math.cos((-v * c.dt) / 2);
        this.vi[index] = damping * Math.sin((-v * c.dt) / 2);
        const kx = (2 * Math.PI * (i < c.nx / 2 ? i : i - c.nx)) / c.width;
        const ky = (2 * Math.PI * (j < c.ny / 2 ? j : j - c.ny)) / c.height;
        const phase = (-(kx * kx + ky * ky) * c.dt) / 2;
        this.kr[index] = Math.cos(phase);
        this.ki[index] = Math.sin(phase);
      }
    norm = Math.sqrt((((norm * c.width) / c.nx) * c.height) / c.ny);
    for (let i = 0; i < n; i++) {
      this.re[i] /= norm;
      this.im[i] /= norm;
    }
  }

  private multiply(r: Float64Array, v: Float64Array) {
    for (let i = 0; i < this.re.length; i++) {
      const a = this.re[i] * r[i] - this.im[i] * v[i];
      this.im[i] = this.re[i] * v[i] + this.im[i] * r[i];
      this.re[i] = a;
    }
  }

  private transform(inverse: boolean) {
    const { nx, ny } = config;
    for (let j = 0; j < ny; j++) {
      this.rowRe.set(this.re.subarray(j * nx, (j + 1) * nx));
      this.rowIm.set(this.im.subarray(j * nx, (j + 1) * nx));
      fft(this.rowRe, this.rowIm, inverse);
      this.re.set(this.rowRe, j * nx);
      this.im.set(this.rowIm, j * nx);
    }
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        this.colRe[j] = this.re[j * nx + i];
        this.colIm[j] = this.im[j * nx + i];
      }
      fft(this.colRe, this.colIm, inverse);
      for (let j = 0; j < ny; j++) {
        this.re[j * nx + i] = this.colRe[j];
        this.im[j * nx + i] = this.colIm[j];
      }
    }
  }

  step(count = 1) {
    for (let s = 0; s < count; s++) {
      // Strang splitting: potential half step → kinetic full step → potential half step.
      this.multiply(this.vr, this.vi);
      this.transform(false);
      this.multiply(this.kr, this.ki);
      this.transform(true);
      this.multiply(this.vr, this.vi);
      this.time += config.dt;
    }
  }

  density() {
    const result = new Float32Array(this.re.length);
    for (let i = 0; i < result.length; i++)
      result[i] = this.re[i] ** 2 + this.im[i] ** 2;
    return result;
  }

  norm() {
    let sum = 0;
    for (let i = 0; i < this.re.length; i++)
      sum += this.re[i] ** 2 + this.im[i] ** 2;
    return (((sum * config.width) / config.nx) * config.height) / config.ny;
  }
}
