import { test } from 'node:test'
import assert from 'node:assert/strict'
import { config } from '../src/physics/doubleSlit.ts'
import { normalizeEndTime, stepsToLimit } from '../src/physics/simulationLimit.ts'

test('time limits are finite, quantized, and resistant to rounding at the end', () => {
  assert.equal(normalizeEndTime(5), 5)
  assert.equal(normalizeEndTime(1.15), 1.15)
  assert.equal(normalizeEndTime(0.0001), config.dt)
  for (const invalid of [NaN, Infinity, -1, 0, Number.MAX_VALUE]) assert.equal(normalizeEndTime(invalid), config.endTime)
  assert.equal(stepsToLimit(2.0020000000001, 2.003), 1)
  assert.equal(stepsToLimit(2.0030000000001, 2.003), 0)
})

test('actual worker continues past t=1.15 and stops at the user limit without reinitializing', async () => {
  let frame: { time: number; density: Float32Array; generation: number }
  const worker = { onmessage: (_event: unknown) => {}, postMessage: (data: typeof frame) => { frame = data } }
  Object.assign(globalThis, { self: worker })
  await import('../src/physics/simulation.worker.ts')
  worker.onmessage({ data: { type: 'reset', generation: 1, potential: new Float32Array(config.nx * config.ny) } })
  worker.onmessage({ data: { type: 'step', count: 1200, endTime: 1.2, generation: 1 } })
  assert.ok(Math.abs(frame!.time - 1.2) < 1e-10)
  const previous = frame!.density
  worker.onmessage({ data: { type: 'step', count: 100, endTime: 1.203, generation: 1 } })
  assert.ok(Math.abs(frame!.time - 1.203) < 1e-10)
  assert.notDeepEqual(frame!.density, previous)
  const final = frame!.density
  worker.onmessage({ data: { type: 'step', count: 100, endTime: 1.203, generation: 1 } })
  assert.deepEqual(frame!.density, final)
})
