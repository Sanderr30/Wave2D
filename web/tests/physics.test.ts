import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fft } from '../src/physics/fft.ts'
import { gaussian, samplePosition } from '../src/physics/gaussian.ts'
import { DoubleSlit, config, normalizeSlitWidth } from '../src/physics/doubleSlit.ts'

test('FFT resolves a complex plane wave and reverses without loss', () => {
  const n = 64, mode = 7
  const re = Float64Array.from({ length: n }, (_, i) => Math.cos(2 * Math.PI * mode * i / n))
  const im = Float64Array.from({ length: n }, (_, i) => Math.sin(2 * Math.PI * mode * i / n))
  const originalRe = re.slice(), originalIm = im.slice()
  fft(re, im)
  assert.ok(Math.abs(re[mode] - n) < 1e-10)
  for (let i = 0; i < n; i++) if (i !== mode) assert.ok(Math.hypot(re[i], im[i]) < 1e-10)
  fft(re, im, true)
  for (let i = 0; i < n; i++) {
    assert.ok(Math.abs(re[i] - originalRe[i]) < 1e-12)
    assert.ok(Math.abs(im[i] - originalIm[i]) < 1e-12)
  }
})

test('free Gaussian stays normalized with the correct mean and spreading', () => {
  for (const t of [0, 1, 3]) {
    let norm = 0, mean = 0, moment = 0
    const dx = 0.01, x0 = -3, sigma = 0.8, k = 1.65
    for (let x = -30; x < 30; x += dx) {
      const p = gaussian(x, t, x0, sigma, k)
      assert.ok(Math.abs(p.re ** 2 + p.im ** 2 - p.density) < 1e-14)
      norm += p.density * dx; mean += x * p.density * dx; moment += x * x * p.density * dx
    }
    assert.ok(Math.abs(norm - 1) < 1e-10)
    assert.ok(Math.abs(mean - (x0 + k * t)) < 1e-10)
    assert.ok(Math.abs(moment - mean ** 2 - (sigma ** 2 + t ** 2 / (4 * sigma ** 2))) < 1e-9)
  }
})

test('sampled positions have the Gaussian mean and variance', () => {
  let seed = 12345
  const random = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 2 ** 32 }
  let sum = 0, square = 0
  for (let i = 0; i < 20000; i++) { const x = samplePosition(random); assert.ok(Number.isFinite(x)); sum += x; square += x * x }
  assert.ok(Math.abs(sum / 20000) < 0.02)
  assert.ok(Math.abs(square / 20000 - 0.64) < 0.025)
  assert.ok(Number.isFinite(samplePosition(() => 0)))
})

test('split-step free evolution conserves norm and follows the correct velocity', () => {
  const simulation = new DoubleSlit({ barrier: false, absorb: false })
  assert.ok(Math.abs(simulation.norm() - 1) < 1e-12)
  simulation.step(100)
  assert.ok(Math.abs(simulation.norm() - 1) < 1e-10)
  let mean = 0
  const density = simulation.density()
  for (let j = 0; j < config.ny; j++) for (let i = 0; i < config.nx; i++) mean += (-6 + i * config.width / config.nx) * density[j * config.nx + i] * config.width / config.nx * config.height / config.ny
  assert.ok(Math.abs(mean - (config.x0 + config.k * simulation.time)) < 0.002)
})

test('two slits reflect and transmit a wave with symmetric density', () => {
  const simulation = new DoubleSlit()
  const { nx, ny, width, height } = config
  let openings = 0, previous = 1
  for (let j = 0; j < ny; j++) {
    const wall = simulation.wall[j * nx + nx / 2]
    if (!wall && previous) openings++
    previous = wall
  }
  assert.equal(openings, 2)
  simulation.step(700)
  const density = simulation.density()
  let right = 0, left = 0, asymmetry = 0
  for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
    const d = density[j * nx + i]
    if (i > nx / 2 + 3) right += d
    if (i < nx / 2 - 3) left += d
    asymmetry += Math.abs(d - density[(ny - j) * nx + i])
  }
  const cell = width / nx * height / ny
  assert.ok(right * cell > 0.1, 'transmission through the apertures')
  assert.ok(left * cell > 0.1, 'reflection on the incident side')
  assert.ok(simulation.norm() <= 1 + 1e-10 && simulation.norm() > 0.3)
  assert.ok(asymmetry * cell < 1e-6)
  // Downstream cross-section has bright central/side fringes separated by minima.
  // Check contrast, rather than assuming an ideal Fraunhofer formula at finite time.
  const column = Math.round(9 / width * nx)
  const center = density[(ny / 2) * nx + column]
  const minimum = density[(ny / 2 + 10) * nx + column]
  const side = density[(ny / 2 + 20) * nx + column]
  assert.ok(center > 10 * minimum && side > 10 * minimum, 'resolved interference fringes')
})

test('slit width changes the potential and numerical transmission while retaining two openings', () => {
  assert.equal(normalizeSlitWidth(NaN), config.slitWidth)
  assert.equal(normalizeSlitWidth(-1), 0)
  assert.equal(normalizeSlitWidth(10), 1.15)
  const narrow = new DoubleSlit({ slitWidth: 0.25 }), wide = new DoubleSlit({ slitWidth: 1.15 })
  function geometry(simulation: DoubleSlit) {
    let openRows = 0, slits = 0, previous = 1
    for (let j = 0; j < config.ny; j++) {
      const blocked = simulation.wall[j * config.nx + config.nx / 2]
      if (!blocked) { openRows++; if (previous) slits++ }
      previous = blocked
    }
    return { openRows, slits }
  }
  assert.equal(geometry(narrow).slits, 2)
  assert.equal(geometry(wide).slits, 2)
  assert.ok(geometry(wide).openRows > geometry(narrow).openRows)
  assert.deepEqual(narrow.density(), wide.density(), 'both runs start from the same prepared packet')
  narrow.step(650); wide.step(650)
  function transmitted(simulation: DoubleSlit) {
    let sum = 0
    const d = simulation.density()
    for (let j = 0; j < config.ny; j++) for (let i = config.nx / 2 + 4; i < config.nx; i++) sum += d[j * config.nx + i]
    return sum * config.width / config.nx * config.height / config.ny
  }
  assert.ok(transmitted(wide) > transmitted(narrow) + 0.08)
})
