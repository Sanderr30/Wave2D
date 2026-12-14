import { test } from 'node:test'
import assert from 'node:assert/strict'
import { config, DoubleSlit } from '../src/physics/doubleSlit.ts'
import { floorPosition, paintPotential } from '../src/scenes/potentialBrush.ts'
import { planeProjection } from '../src/scenes/renderers/primitives.ts'

test('drawing maps to the displayed floor at different viewport sizes', () => {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const project = planeProjection(w, h, 1)
    for (const [x, y] of [[0, 0], [-5, 3], [4, -2]]) {
      const point = floorPosition(...project(x, y), w, h)
      assert.ok(Math.abs(point[0] - x) < 1e-12)
      assert.ok(Math.abs(point[1] - y) < 1e-12)
    }
  }
})

test('draw and eraser create continuous strokes without mutating saved fields', () => {
  const empty = new Float32Array(config.nx * config.ny)
  const drawn = paintPotential(empty, [0, -3], [0, 3], false)
  assert.ok(empty.every(v => v === 0))
  const xIndex = config.nx / 2
  for (let j = 20; j < 108; j++) assert.equal(drawn[j * config.nx + xIndex], config.barrierHeight)
  const erased = paintPotential(drawn, [-1, 0], [1, 0], true)
  assert.equal(erased[config.ny / 2 * config.nx + xIndex], 0)
  assert.equal(drawn[config.ny / 2 * config.nx + xIndex], config.barrierHeight)
  assert.equal(erased[30 * config.nx + xIndex], config.barrierHeight)
  assert.deepEqual(paintPotential(empty, [20, 20], [25, 25], false), empty)
})

test('custom potential replaces the slit geometry and is applied by the propagator', () => {
  const slit = new DoubleSlit({ absorb: false })
  const custom = new DoubleSlit({ potential: slit.potential, absorb: false })
  const free = new DoubleSlit({ potential: new Float32Array(config.nx * config.ny), absorb: false })
  assert.ok(free.wall.every(value => value === 0))
  slit.step(30); custom.step(30)
  assert.deepEqual(custom.density(), slit.density())
  assert.ok(Math.abs(custom.norm() - 1) < 1e-10)
  assert.throws(() => new DoubleSlit({ potential: new Float32Array(3) }), /Invalid potential/)
  const invalid = new Float32Array(config.nx * config.ny); invalid[10] = NaN
  assert.throws(() => new DoubleSlit({ potential: invalid }), /Invalid potential/)
})

test('near-zero slit widths approach a closed barrier, and zero closes every row', () => {
  const closed = new DoubleSlit({ slitWidth: 0 })
  const tiny = new DoubleSlit({ slitWidth: 0.01 })
  const resolved = new DoubleSlit({ slitWidth: 0.1 })
  const center = config.nx / 2
  for (let j = 0; j < config.ny; j++) assert.equal(closed.potential[j * config.nx + center], config.barrierHeight)
  const aperture = (config.ny / 2 + 12) * config.nx + center
  assert.ok(tiny.potential[aperture] > 0 && tiny.potential[aperture] < config.barrierHeight)
  assert.equal(resolved.potential[aperture], 0)
})

test('rotated views fit the floor and keep paint coordinates accurate', () => {
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const yaw of [-Math.PI, -Math.PI / 2, -0.7, 0, 0.9, Math.PI / 2]) for (const elevation of [0.18, 0.48, 1.2]) {
    const camera = { yaw, elevation }
    const project = planeProjection(w, h, 1, camera)
    for (const [x, y] of [[-6, -4], [6, 4], [-6, 4], [6, -4], [1, 2]]) {
      const pixel = project(x, y)
      const inverse = floorPosition(...pixel, w, h, camera)
      assert.ok(Math.abs(inverse[0] - x) < 1e-11)
      assert.ok(Math.abs(inverse[1] - y) < 1e-11)
      assert.ok(pixel[0] >= 0 && pixel[0] <= w && pixel[1] >= 0 && pixel[1] <= h)
    }
    const pixel = project(1, 2)
    const field = paintPotential(new Float32Array(config.nx * config.ny), floorPosition(...pixel, w, h, camera), [1, 2], false)
    const index = Math.round(6 / config.height * config.ny) * config.nx + Math.round(7 / config.width * config.nx)
    assert.equal(field[index], config.barrierHeight)
  }
})
