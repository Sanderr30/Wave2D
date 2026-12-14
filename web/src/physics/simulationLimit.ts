import { config } from './doubleSlit'

// Limits are physical simulation time, quantized to the solver's fixed timestep.
export function normalizeEndTime(value: number) {
  if (!Number.isFinite(value) || value <= 0) return config.endTime
  const ticks = Math.round(value / config.dt)
  if (!Number.isSafeInteger(ticks)) return config.endTime
  return Number((Math.max(1, ticks) * config.dt).toFixed(3))
}

export function stepsToLimit(time: number, endTime: number, requested = 2) {
  const remaining = Math.max(0, Math.round((normalizeEndTime(endTime) - time) / config.dt))
  return Math.min(remaining, Math.max(0, Math.floor(requested)))
}
