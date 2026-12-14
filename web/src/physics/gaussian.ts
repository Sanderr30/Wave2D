/** Exact normalized free Gaussian, dimensionless ℏ = m = 1.
 * Initial density has variance sigma², mean x0 and momentum k.
 */
export function gaussian(x: number, t = 0, x0 = 0, sigma = 0.8, k = 3) {
  const q = t / (2 * sigma * sigma)
  const delta = x - x0 - k * t
  const variance = sigma * sigma * (1 + q * q)
  const density = Math.exp(-delta * delta / (2 * variance)) / Math.sqrt(2 * Math.PI * variance)
  const phase = k * x - k * k * t / 2 + delta * delta * q / (4 * variance) - Math.atan(q) / 2
  const amplitude = Math.sqrt(density)
  return { re: amplitude * Math.cos(phase), im: amplitude * Math.sin(phase), density }
}

export function samplePosition(random = Math.random, sigma = 0.8): number {
  // Box–Muller: independent copies of the initial state, not repeated collapse.
  return sigma * Math.sqrt(-2 * Math.log(Math.max(random(), Number.EPSILON))) * Math.cos(2 * Math.PI * random())
}
