export const radians = (degrees: number) => degrees * Math.PI / 180
export function transmission(angle: number, degree = 1) {
  return (1 - degree) / 2 + degree * Math.cos(radians(angle)) ** 2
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
