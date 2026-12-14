import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { gsap } from 'gsap'
import { SceneRuntime } from '../src/scenes/SceneRuntime.ts'
import { config } from '../src/physics/doubleSlit.ts'
import { initialPeak, sampleField, transitionDensity } from '../src/scenes/renderers/fieldSampling.ts'
import { PositionMeasurements, binWidth, positionHistogram } from '../src/scenes/measurements.ts'

class WorkerStub {
  static instances: WorkerStub[] = []
  messages: { type: string; generation: number; count?: number; endTime?: number; slitWidth?: number; potential?: Float32Array }[] = []
  terminated = false
  onmessage: ((event: { data: { density: Float32Array; time: number; generation: number } }) => void) | null = null
  onerror: (() => void) | null = null
  constructor() { WorkerStub.instances.push(this) }
  postMessage(message: { type: string; generation: number; count?: number; endTime?: number; slitWidth?: number; potential?: Float32Array }) { this.messages.push(message) }
  terminate() { this.terminated = true }
  reply(time: number, generation = this.messages.at(-1)!.generation) {
    this.onmessage?.({ data: { density: new Float32Array(config.nx * config.ny), time, generation } })
  }
}

// No DOM or browser is needed to verify scene timing and worker message races.
Object.assign(globalThis, { window: { matchMedia: () => ({ matches: false }) }, Worker: WorkerStub })
after(() => gsap.ticker.sleep())
const callbacks = { onTime: () => {}, onComplete: () => {}, onSimulationError: () => {} }

test('5 → 6 keeps the current plane and holds propagation until the visual transition ends', () => {
  const runtime = new SceneRuntime(callbacks)
  try {
    runtime.setScene(4)
    runtime.state.progress = 0.63
    runtime.setScene(5)
    assert.equal(runtime.state.progress, 0.63)
    assert.equal(runtime.state.simulationMix, 0)
    const worker = WorkerStub.instances.at(-1)!
    worker.reply(0)
    runtime.tick(0.016, 100, true, [])
    assert.equal(worker.messages.length, 1, 'only the initial reset has been sent')
    runtime.state.simulationMix = 1
    runtime.tick(0.016, 200, true, [])
    assert.equal(worker.messages.at(-1)!.type, 'step')
  } finally { runtime.destroy() }
})

test('direct entry to double slit is independent; pause sends no evolution request', () => {
  const runtime = new SceneRuntime(callbacks)
  try {
    runtime.setScene(5)
    assert.equal(runtime.state.progress, 1)
    assert.equal(runtime.state.simulationMix, 1)
    assert.equal(runtime.state.time, 0)
    const worker = WorkerStub.instances.at(-1)!
    worker.reply(0)
    runtime.tick(0.016, 100, false, [])
    assert.equal(worker.messages.length, 1)
    runtime.tick(0.016, 200, true, [])
    assert.equal(worker.messages.length, 2)
  } finally { runtime.destroy() }
})

test('reset and navigation discard stale worker replies and release the previous worker', () => {
  const runtime = new SceneRuntime(callbacks)
  try {
    runtime.setScene(5)
    const old = WorkerStub.instances.at(-1)!
    const oldGeneration = old.messages[0].generation
    old.reply(0.4)
    runtime.reset()
    assert.equal(old.terminated, true)
    assert.equal(runtime.state.time, 0)
    assert.equal(runtime.state.field, null)
    old.reply(0.8, oldGeneration)
    assert.equal(runtime.state.time, 0)
    const current = WorkerStub.instances.at(-1)!
    runtime.setScene(1)
    assert.equal(current.terminated, true)
    current.reply(0.9)
    assert.equal(runtime.state.time, 0)
    assert.equal(runtime.state.progress, 0)
    assert.equal(runtime.state.field, null)
  } finally { runtime.destroy() }
})

test('surface transition starts at the 2D Gaussian and finishes at the numerical density', () => {
  const field = new Float32Array(config.nx * config.ny).fill(initialPeak * 0.37)
  assert.equal(transitionDensity(0, 0, 0, field), 1)
  assert.ok(Math.abs(transitionDensity(-2, 0.5, 1, field) - 0.37) < 1e-7)
  for (const mix of [0.1, 0.5, 0.75, 0.95]) {
    const d = transitionDensity(-2, 0.5, mix, field)
    assert.ok(Number.isFinite(d) && d >= 0)
  }
})

test('bilinear surface sampling resolves grid values and finite boundary values', () => {
  const field = Float32Array.from({ length: config.nx * config.ny }, (_, i) => i % config.nx + 2 * Math.floor(i / config.nx))
  const x = -6 + 10.5 * config.width / config.nx
  const y = -4 + 12.25 * config.height / config.ny
  assert.ok(Math.abs(sampleField(field, x, y) - 35) < 1e-10)
  assert.equal(sampleField(field, -100, -100), 0)
  assert.equal(sampleField(field, 100, 100), config.nx - 1 + 2 * (config.ny - 1))
})

test('measurement sequence pauses exactly, resets, and builds an independent distribution', () => {
  const runtime = new SceneRuntime(callbacks)
  try {
    runtime.setScene(1)
    for (let i = 0; i < 20; i++) runtime.tick(0.05, i * 50, true, [])
    assert.equal(runtime.state.measurementCount, 1)
    const x = runtime.state.measurementPosition, age = runtime.state.measurementAge
    for (let i = 0; i < 50; i++) runtime.tick(0.05, 1000 + i * 50, false, [])
    assert.equal(runtime.state.measurementPosition, x)
    assert.equal(runtime.state.measurementAge, age)
    runtime.reset()
    assert.equal(runtime.state.measurementCount, 0)
    assert.equal(runtime.state.observations.length, 0)
    runtime.setScene(2)
    assert.equal(runtime.state.densityMix, 1)
    for (let i = 0; i < 160; i++) runtime.tick(0.05, i * 50, true, [])
    assert.ok(runtime.state.observations.length >= 225)
    assert.equal(runtime.state.progress, 1)
  } finally { runtime.destroy() }
})

test('empirical histogram is normalized and measurement history stays bounded', () => {
  const bins = positionHistogram([-0.5, 0, 0, 0.5])
  assert.ok(Math.abs(bins.reduce((sum, density) => sum + density * binWidth, 0) - 1) < 1e-12)
  assert.equal(bins[24], 2)
  assert.equal(positionHistogram([]).reduce((a, b) => a + b, 0), 0)
  const measurements = new PositionMeasurements(() => 0.4)
  measurements.advance(30, true)
  assert.equal(measurements.positions.length, 480)
  assert.ok(measurements.count > 480)
  assert.ok(measurements.positions.every(Number.isFinite))
  measurements.reset()
  assert.equal(measurements.count, 0)
  assert.equal(measurements.positions.length, 0)
})

test('slit-width changes reset the actual worker parameters and discard earlier frames', () => {
  const runtime = new SceneRuntime(callbacks)
  try {
    runtime.setSlitWidth(0.4)
    runtime.setScene(5)
    const worker = WorkerStub.instances.at(-1)!
    assert.equal(worker.messages[0].slitWidth, 0.4)
    worker.reply(0.6)
    const earlier = worker.messages[0].generation
    runtime.setSlitWidth(1.15)
    assert.equal(runtime.state.time, 0)
    assert.equal(runtime.state.field, null)
    assert.equal(runtime.state.slitWidth, 1.15)
    assert.equal(worker.messages.at(-1)!.slitWidth, 1.15)
    assert.equal(worker.terminated, false, 'slider reuses the existing worker')
    worker.reply(0.8, earlier)
    assert.equal(runtime.state.time, 0)
    runtime.setSlitWidth(0.25)
    assert.equal(worker.messages.at(-1)!.slitWidth, 0.25)
    worker.reply(0)
    runtime.tick(0.016, 100, false, [])
    assert.equal(worker.messages.at(-1)!.type, 'reset', 'a paused simulation stays paused')
  } finally { runtime.destroy() }
})

test('time evolution advances immediately and resets both linked views to the same state', () => {
  const runtime = new SceneRuntime(callbacks)
  try {
    runtime.setScene(3)
    assert.equal(runtime.state.progress, 1)
    runtime.tick(0.05, 100, true, [])
    assert.equal(runtime.state.time, 0.05)
    runtime.tick(0.05, 200, false, [])
    assert.equal(runtime.state.time, 0.05)
    runtime.reset()
    assert.equal(runtime.state.time, 0)
    assert.equal(runtime.state.progress, 1)
  } finally { runtime.destroy() }
})

test('painted potential previews without worker resets, commits once, and survives replay and navigation', () => {
  const runtime = new SceneRuntime(callbacks)
  const potential = new Float32Array(config.nx * config.ny)
  potential[100] = config.barrierHeight
  try {
    runtime.setPotential(potential)
    runtime.setScene(6)
    const worker = WorkerStub.instances.at(-1)!
    assert.equal(runtime.state.progress, 1)
    assert.equal(worker.messages[0].potential, potential)
    worker.reply(0.5)
    const previousGeneration = worker.messages[0].generation
    const changed = potential.slice(); changed[101] = config.barrierHeight
    runtime.setPotential(changed, true)
    runtime.tick(0.016, 100, true, [])
    worker.reply(0.8, previousGeneration)
    assert.equal(runtime.state.time, 0)
    assert.equal(runtime.state.field, null)
    assert.equal(worker.messages.length, 1, 'no simulation is rebuilt during a stroke')
    runtime.setPotential(changed, false)
    assert.equal(worker.messages.length, 2)
    assert.equal(worker.messages.at(-1)!.potential, changed)
    worker.reply(0)
    runtime.tick(0.016, 200, true, [])
    assert.equal(worker.messages.at(-1)!.type, 'step')
    runtime.reset()
    assert.equal(WorkerStub.instances.at(-1)!.messages[0].potential, changed)
    runtime.setScene(5)
    assert.equal(WorkerStub.instances.at(-1)!.messages[0].potential, undefined)
    runtime.setScene(6)
    assert.equal(WorkerStub.instances.at(-1)!.messages[0].potential, changed)
  } finally { runtime.destroy() }
})

test('camera rotation preserves the numerical field, time, and painted potential', () => {
  const runtime = new SceneRuntime(callbacks)
  try {
    runtime.setScene(6)
    const worker = WorkerStub.instances.at(-1)!
    worker.reply(0.4)
    const { field, potential } = runtime.state
    const messages = worker.messages.length
    runtime.setCamera({ yaw: 1.2, elevation: 0.7 })
    assert.equal(runtime.state.field, field)
    assert.equal(runtime.state.potential, potential)
    assert.equal(runtime.state.time, 0.4)
    assert.equal(worker.messages.length, messages)
  } finally { runtime.destroy() }
})

test('simulation limits allow continuation past the old end without reset and bound the final step', () => {
  for (const scene of [5, 6] as const) {
    let completed = 0
    const runtime = new SceneRuntime({ ...callbacks, onComplete: () => completed++ })
    try {
      runtime.setScene(scene)
      const worker = WorkerStub.instances.at(-1)!
      worker.reply(config.endTime)
      assert.equal(completed, 1)
      const field = runtime.state.field
      runtime.setEndTime(2.003)
      assert.equal(runtime.state.field, field)
      runtime.tick(0.016, 100, false, [])
      assert.equal(worker.messages.length, 1, 'changing limit preserves pause')
      runtime.tick(0.016, 200, true, [])
      assert.equal(worker.messages.at(-1)!.type, 'step')
      assert.equal(worker.messages.at(-1)!.endTime, 2.003)
      worker.reply(2.002)
      runtime.tick(0.016, 300, true, [])
      assert.equal(worker.messages.at(-1)!.count, 1, 'last batch must not overrun')
      worker.reply(2.003)
      assert.equal(completed, 2)
      const count = worker.messages.length
      runtime.tick(0.016, 400, true, [])
      assert.equal(worker.messages.length, count)
      runtime.setEndTime(1)
      assert.equal(completed, 3, 'shortening below current time pauses')
      runtime.reset()
      const nextWorker = WorkerStub.instances.at(-1)!
      nextWorker.reply(0)
      runtime.tick(0.016, 500, true, [])
      assert.equal(nextWorker.messages.at(-1)!.endTime, 1, 'replay retains the chosen limit')
    } finally { runtime.destroy() }
  }
})
