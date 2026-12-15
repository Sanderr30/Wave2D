import { test } from 'node:test'
import assert from 'node:assert/strict'
import { field, fresnel, transmission, nicol, throughAnalyzer, pulseField, pulseLength } from '../src/polarization/physics'

test('pulse: intensity FWHM equals c Δt and the carrier translates with the envelope in vacuum', () => {
  const c = 299792458 * 1e-9
  for (const duration of [.2, 1, 3]) {
    assert.ok(Math.abs(pulseLength(duration) - c * duration) < 1e-14)
    for (const sign of [-1, 1]) {
      const z = .4 + sign * c * duration / 4 // two metres per unit z
      const start = pulseField(z, 0, duration)
      assert.ok(Math.abs(start.envelope ** 2 - .5) < 1e-13)
      const after = pulseField(z + c / 2, 1, duration)
      assert.ok(Math.abs(start.value - after.value) < 1e-13)
      assert.ok(Math.abs(start.envelope - after.envelope) < 1e-13)
    }
    const time = 2
    for (const delta of [0, -duration / 2, duration / 2]) {
      const { envelope } = pulseField(.4 + c * time / 2, time + delta, duration)
      assert.ok(Math.abs(envelope ** 2 - (delta ? .5 : 1)) < 1e-13)
    }
  }
})

test('analyzer: signed projection, periodicity and intensity agree from 0 to 180 degrees', () => {
  for (let angle = 0; angle <= 180; angle++) {
    const a = angle * Math.PI / 180
    for (const phase of [0, .35, 2, Math.PI]) {
      const [x, y] = throughAnalyzer(phase, angle)
      const input = Math.cos(phase)
      assert.ok(Math.abs(x * Math.sin(a) - y * Math.cos(a)) < 1e-14)
      assert.ok(Math.abs(x * Math.cos(a) + y * Math.sin(a) - input * Math.cos(a)) < 1e-14)
      assert.ok(Math.abs(x * x + y * y - input ** 2 * transmission(angle)) < 1e-14)
    }
  }
})

test('Nicol schematic: incidence exceeds the critical angle for the ordinary ray', () => {
  const {ordinary, cement, extraordinary, run, rise} = nicol
  assert.ok(extraordinary < cement && cement < ordinary)
  const inclination = Math.atan2(rise, run)
  assert.ok(Math.PI / 2 - inclination > Math.asin(cement / ordinary))
  assert.ok(rise / Math.tan(2 * inclination) < run)
})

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
