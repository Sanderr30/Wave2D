// Teaching models use infinite nuclear mass and neglect relativistic/fine-structure corrections.
export const BOHR_PM = 52.9177
export const RYDBERG_EV = 13.605693
export const HC_EV_NM = 1239.841984
export const MU_B_EV_T = 5.7883818e-5
export const MERCURY_EXCITATION_EV = 4.9
export const energy = (n: number, z = 1) => -RYDBERG_EV * z * z / (n * n)
export const radius = (n: number, z = 1) => BOHR_PM * n * n / z
export function photon(upper: number, lower: number, z = 1) {
  if (!Number.isInteger(upper) || !Number.isInteger(lower) || upper <= lower || lower < 1 || z < 1) throw new RangeError('Emission needs upper > lower ≥ 1 and Z ≥ 1')
  const ev = energy(upper, z) - energy(lower, z)
  return { ev, nm: HC_EV_NM / ev }
}
// Repulsive Coulomb trajectory, in dimensionless units with asymptotic speed 1.
// a is half the head-on closest approach; theta = 2 atan(a / |b|).
export function rutherfordPath(impact: number, a = .22): [number, number][] {
  const b = Math.abs(impact), e = Math.sqrt(1 + (b / a) ** 2)
  const sign = impact < 0 ? -1 : 1
  const angle = Math.atan2(b, a), cos = Math.cos(angle), sin = Math.sin(angle)
  const points: [number, number][] = []
  for (let i = 0; i <= 200; i++) {
    const u = -3.3 + i / 200 * 6.6
    const x = a * (e + Math.cosh(u)), y = a * Math.sqrt(e * e - 1) * Math.sinh(u)
    points.push([-cos * x + sin * y, sign * (sin * x + cos * y)])
  }
  return points
}
export const scatteringAngle = (b: number, a = .22) => 2 * Math.atan2(a, Math.abs(b)) * 180 / Math.PI
export function collisionLoss(ev: number) {
  const collisions = Math.floor((ev + 1e-10) / MERCURY_EXCITATION_EV)
  return { collisions, remaining: Math.max(0, ev - collisions * MERCURY_EXCITATION_EV) }
}
// A deliberately schematic current trace: excitation losses plus a retarding collector.
export function franckCurrent(voltage: number) {
  const phase = collisionLoss(voltage).remaining
  return Math.max(0, (1 - Math.exp(-voltage / 5)) * (.18 + .82 / (1 + Math.exp(-(phase - 1.1) * 3))))
}
const factorial = (n: number): number => n < 2 ? 1 : n * factorial(n - 1)
export function laguerre(k: number, alpha: number, x: number) {
  let a = 1, b = 1 + alpha - x
  if (k === 0) return a
  for (let i = 2; i <= k; i++) { const next = ((2 * i - 1 + alpha - x) * b - (i - 1 + alpha) * a) / i; a = b; b = next }
  return b
}
export function legendre(l: number, m: number, x: number) {
  let p = 1
  for (let i = 1; i <= m; i++) p *= -(2 * i - 1) * Math.sqrt(Math.max(0, 1 - x * x))
  if (l === m) return p
  let q = x * (2 * m + 1) * p
  for (let i = m + 2; i <= l; i++) { const next = ((2 * i - 1) * x * q - (i + m - 1) * p) / (i - m); p = q; q = next }
  return q
}
export function validQuantumNumbers(n: number, l: number, m: number) {
  return Number.isInteger(n) && Number.isInteger(l) && Number.isInteger(m) && n >= 1 && l >= 0 && l < n && Math.abs(m) <= l
}
/** Hydrogen density in units a0^-3; r is in Bohr radii, with complex Y_l^m. */
export function orbitalDensity(n: number, l: number, m: number, r: number, cosTheta: number) {
  if (!validQuantumNumbers(n, l, m) || r < 0) return 0
  const rho = 2 * r / n, am = Math.abs(m)
  const radial = (2 / n) ** 3 * factorial(n - l - 1) / (2 * n * factorial(n + l)) * Math.exp(-rho) * rho ** (2 * l) * laguerre(n - l - 1, 2 * l + 1, rho) ** 2
  const angular = (2 * l + 1) / (4 * Math.PI) * factorial(l - am) / factorial(l + am) * legendre(l, am, cosTheta) ** 2
  return radial * angular
}
export type Vector3 = [number, number, number]
// Inverse-CDF sampling is deterministic: rotating never resamples the orbital cloud.
export function orbitalCloud(n: number, l: number, m: number, count = 2400): Vector3[] {
  if (!validQuantumNumbers(n, l, m)) throw new RangeError('Invalid quantum numbers')
  const bins = 1200, extent = 12 * n * n
  const radial: number[] = [], angular: number[] = []
  let rs = 0, ts = 0
  for (let i = 0; i < bins; i++) {
    const r = (i + .5) / bins * extent, c = -1 + (i + .5) / bins * 2
    // Any angular point with nonzero density cancels in radial normalization.
    const rho = 2 * r / n
    rs += r * r * Math.exp(-rho) * rho ** (2 * l) * laguerre(n - l - 1, 2 * l + 1, rho) ** 2
    ts += legendre(l, Math.abs(m), c) ** 2
    radial.push(rs); angular.push(ts)
  }
  let seed = 137 + n * 71 + l * 17 + m * 3
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  const sample = (cdf: number[], sum: number) => {
    const target = random() * sum
    let lo = 0, hi = bins - 1
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (cdf[mid] < target) lo = mid + 1; else hi = mid }
    return (lo + random()) / bins
  }
  return Array.from({ length: count }, () => {
    const r = sample(radial, rs) * extent, c = sample(angular, ts) * 2 - 1, phi = random() * 2 * Math.PI
    const s = Math.sqrt(1 - c * c)
    return [r * s * Math.cos(phi), r * s * Math.sin(phi), r * c]
  })
}
export const tetrahedron: Vector3[] = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(v => v.map(x => x / Math.sqrt(3)) as Vector3)
export const tetrahedralAngle = Math.acos(-1 / 3) * 180 / Math.PI
export const hybridCoefficients = [[1, 1, 1, 1], [1, 1, -1, -1], [1, -1, 1, -1], [1, -1, -1, 1]].map(v => v.map(x => x / 2))
export const dipoleAllowed = (l1: number, m1: number, l2: number, m2: number, flipSpin = false) => Math.abs(l1 - l2) === 1 && Math.abs(m1 - m2) <= 1 && !flipSpin
export function addElectron(shell: readonly (readonly number[])[], orbital: number, spin: number) {
  if (!shell[orbital] || (spin !== 1 && spin !== -1) || shell[orbital].length >= 2 || shell[orbital].includes(spin)) return null
  return shell.map((pair, i) => i === orbital ? [...pair, spin] : [...pair])
}
