import { samplePosition } from '../physics/gaussian.ts'

export const measurementSigma = 1.15
export const measurementMomentum = 1.65
export const binWidth = 0.25

/** Independent measurements of repeated preparations, never a particle path. */
export class PositionMeasurements {
  positions: number[] = []
  position = 0
  age = 0
  elapsed = 0
  count = 0
  private clock = 0
  private random: () => number

  constructor(random = Math.random) { this.random = random }

  reset() { this.positions = []; this.position = 0; this.age = 0; this.elapsed = 0; this.count = 0; this.clock = 0 }

  advance(dt: number, accumulate: boolean) {
    this.elapsed += dt; this.age += dt; this.clock += dt
    const interval = accumulate ? 0.3 : 0.72
    while (this.clock >= interval) {
      this.clock -= interval
      const batch = accumulate ? 9 : 1
      const fresh = Array.from({ length: batch }, () => samplePosition(this.random, measurementSigma))
      this.count += batch
      this.positions = [...this.positions, ...fresh].slice(-(accumulate ? 480 : 32))
      this.position = fresh[fresh.length - 1]; this.age = this.clock
    }
  }
}

export function positionHistogram(positions: number[]) {
  const bins = new Float64Array(48)
  for (const x of positions) {
    const index = Math.floor((x + 6) / binWidth)
    if (index >= 0 && index < bins.length) bins[index]++
  }
  if (positions.length) for (let i = 0; i < bins.length; i++) bins[i] /= positions.length * binWidth
  return bins
}
