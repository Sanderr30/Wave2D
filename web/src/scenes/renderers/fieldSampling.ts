import { config } from '../../physics/doubleSlit.ts'

/** Bilinear sampling of the worker field, with no invented interference. */
export function sampleField(field: Float32Array, x: number, y: number) {
  const fx = Math.max(0, Math.min(config.nx - 1, (x / config.width + 0.5) * config.nx))
  const fy = Math.max(0, Math.min(config.ny - 1, (y / config.height + 0.5) * config.ny))
  const x0 = Math.floor(fx), y0 = Math.floor(fy)
  const x1 = Math.min(x0 + 1, config.nx - 1), y1 = Math.min(y0 + 1, config.ny - 1)
  const tx = fx - x0, ty = fy - y0
  const a = field[y0 * config.nx + x0] * (1 - tx) + field[y0 * config.nx + x1] * tx
  const b = field[y1 * config.nx + x0] * (1 - tx) + field[y1 * config.nx + x1] * tx
  return a * (1 - ty) + b * ty
}

export const initialPeak = 1 / (2 * Math.PI * config.sigmaX * config.sigmaY)

export function transitionDensity(x: number, y: number, mix: number, field: Float32Array | null) {
  const center = config.x0 * mix
  const sx = 0.8 + (config.sigmaX - 0.8) * mix
  const sy = 0.95 + (config.sigmaY - 0.95) * mix
  const gaussian = Math.exp(-((x - center) ** 2) / (2 * sx ** 2) - y * y / (2 * sy ** 2))
  if (!field || mix < 0.75) return gaussian
  const blend = Math.min(1, (mix - 0.75) * 4)
  return gaussian * (1 - blend) + sampleField(field, x, y) / initialPeak * blend
}
