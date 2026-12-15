/** Exact normalized free Gaussian, dimensionless ℏ = m = 1.
 * Initial density has variance sigma², mean x0 and momentum k.
 */
export function gaussian(x: number, t = 0, x0 = 0, sigma = 0.8, k = 3) {
  // Schrödinger dispersion ω(k) = k²/2.
  return quadraticPacket(x, t, x0, sigma, k, (k * k) / 2, k, 1);
}

/** Gaussian Fourier integral with ω(k+s) = ω₀ + v_g s + D s²/2. */
export function quadraticPacket(
  x: number,
  t: number,
  x0: number,
  sigma: number,
  k: number,
  omega: number,
  groupSpeed: number,
  curvature: number,
) {
  const q = (curvature * t) / (2 * sigma * sigma);
  const delta = x - x0 - groupSpeed * t;
  const variance = sigma * sigma * (1 + q * q);
  const density =
    Math.exp((-delta * delta) / (2 * variance)) /
    Math.sqrt(2 * Math.PI * variance);
  const phase =
    k * x - omega * t + (delta * delta * q) / (4 * variance) - Math.atan(q) / 2;
  const amplitude = Math.sqrt(density);
  return {
    re: amplitude * Math.cos(phase),
    im: amplitude * Math.sin(phase),
    density,
  };
}

export function samplePosition(random = Math.random, sigma = 0.8): number {
  // Box–Muller: independent copies of the initial state, not repeated collapse.
  return (
    sigma *
    Math.sqrt(-2 * Math.log(Math.max(random(), Number.EPSILON))) *
    Math.cos(2 * Math.PI * random())
  );
}
