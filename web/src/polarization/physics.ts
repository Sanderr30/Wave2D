import { cosPi } from '../physics/angles'
export const radians = (degrees: number) => degrees * Math.PI / 180
export function transmission(angle: number, degree = 1) {
  return (1 - degree) / 2 + degree * cosPi(angle / 180) ** 2
}
export function field(phase: number, angle: number, ratio: number, delay: number): [number, number] {
  const x = Math.cos(phase), y = ratio * Math.cos(phase + radians(delay))
  const a = radians(angle)
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
}
export function fresnel(angle: number, index: number) {
  const i = radians(angle), t = Math.asin(Math.sin(i) / index)
  const ci = Math.cos(i), ct = Math.cos(t)
  return { refraction: t, s: ((ci - index * ct) / (ci + index * ct)) ** 2, p: ((index * ci - ct) / (index * ci + ct)) ** 2, brewster: Math.atan(index) * 180 / Math.PI }
}

export const pulseLength = (durationNs: number) => durationNs * 0.299792458

// The plotted interval 0 ≤ z ≤ 1 spans two metres. The time axis is slowed
// down to 1 ns per second of animation. Both carrier and envelope use c.
export function pulseField(z: number, animationTime: number, durationNs: number) {
  const width = pulseLength(durationNs)
  // Repeat only after the tails at the two ends of the window fall below
  // 0.02% of peak intensity. A short pulse needn't wait for a long one.
  const margin = 1.8 * width
  const centre = (0.8 + margin + pulseLength(animationTime)) % (2 + 2 * margin) - margin
  const offset = 2 * z - centre
  const envelope = Math.exp(-2 * Math.LN2 * (offset / width) ** 2)
  return { envelope, value: envelope * Math.cos(12 * Math.PI * offset) }
}

export function throughAnalyzer(phase: number, angle: number): [number, number] {
  const c = cosPi(angle / 180), component = Math.cos(phase) * c
  return [component * c, component * Math.sin(radians(angle))]
}

// Principal indices near the sodium D line. The extraordinary ray's effective
// index also depends on propagation direction with respect to the optic axis.
export const nicol = { ordinary: 1.658, extraordinary: 1.486, cement: 1.55, run: 550, rise: 160 }
