import { test } from 'node:test'
import assert from 'node:assert/strict'
import { field, fresnel, transmission } from '../src/polarization/physics'

test('ideal analyzer: aligned, crossed, and unpolarized limits', () => {
  assert.equal(transmission(0), 1)
  assert.ok(transmission(90) < 1e-20)
  assert.ok(Math.abs(transmission(45) - .5) < 1e-12)
  for (let angle = 0; angle <= 180; angle++) assert.equal(transmission(angle, 0), .5)
})
test('partially polarized mixture recovers the degree from its extrema', () => {
  for (const degree of [0, .2, .7, 1]) {
    const max = transmission(0, degree), min = transmission(90, degree)
    assert.ok(Math.abs((max - min) / (max + min) - degree) < 1e-12)
  }
})
test('equal quadrature components trace a circle, in-phase components a line', () => {
  for (let phase = 0; phase < 7; phase += .07) {
    const [x, y] = field(phase, 0, 1, 90)
    assert.ok(Math.abs(x * x + y * y - 1) < 1e-12)
    const [a, b] = field(phase, 0, .4, 0)
    assert.ok(Math.abs(b - .4 * a) < 1e-12)
  }
})
test('Fresnel reflection obeys normal incidence and Brewster geometry', () => {
  for (const index of [1.1, 1.5, 1.7, 2]) {
    const normal = fresnel(0, index)
    assert.ok(Math.abs(normal.s - ((1 - index) / (1 + index)) ** 2) < 1e-12)
    assert.ok(Math.abs(normal.s - normal.p) < 1e-12)
    const brewster = fresnel(normal.brewster, index)
    assert.ok(brewster.p < 1e-25)
    assert.ok(Math.abs(brewster.refraction + normal.brewster * Math.PI / 180 - Math.PI / 2) < 1e-12)
  }
})
