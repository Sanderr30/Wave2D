import { defaultCamera } from './projection'
import type { Camera } from './projection'
import { normalizeEndTime, stepsToLimit } from '../physics/simulationLimit'
import { gsap } from 'gsap'
import { config, normalizeSlitWidth } from '../physics/doubleSlit.ts'
import type { SceneIndex } from '../content/en'
import type { VisualState } from './types'
import { PositionMeasurements } from './measurements.ts'

interface Callbacks {
  onTime: (time: number) => void
  onComplete: () => void
  onSimulationError: () => void
}

/** Scene timing and simulation lifecycle, separate from React and drawing. */
export class SceneRuntime {
  state: VisualState = { camera: defaultCamera, time: 0, progress: 0, densityMix: 0, simulationMix: 0, slitWidth: config.slitWidth, potential: new Float32Array(config.nx * config.ny), samples: [], observations: [], measurementPosition: 0, measurementAge: 0, measurementCount: 0, field: null }
  scene: SceneIndex = 0
  revision = 0
  private endTime = config.endTime
  private callbacks: Callbacks
  private initialized = false
  private worker: Worker | null = null
  private busy = false
  private editing = false
  private generation = 0
  private lastStep = 0
  private lastReport = 0
  private animation: gsap.core.Timeline | null = null
  private transition: gsap.core.Timeline | null = null
  private reducedMotion: boolean
  private measurements = new PositionMeasurements()

  constructor(callbacks: Callbacks) {
    this.callbacks = callbacks
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  setScene(next: SceneIndex) {
    if (this.initialized && this.scene === next) return
    const fromDimensions = this.initialized && this.scene === 4 && next === 5
    const previousProgress = this.state.progress
    this.initialized = true
    this.animation?.kill(); this.transition?.kill(); gsap.killTweensOf(this.state)
    this.animation = null; this.transition = null
    this.worker?.terminate(); this.worker = null
    this.scene = next
    this.state.time = 0; this.state.field = null; this.state.densityMix = next === 2 ? 1 : 0; this.state.samples = []
    this.measurements.reset(); this.syncMeasurements()
    this.state.progress = next >= 5 ? (fromDimensions ? previousProgress : 1) : next === 3 || (next === 2 && this.reducedMotion) ? 1 : 0
    this.state.simulationMix = next >= 5 && !fromDimensions ? 1 : 0
    this.callbacks.onTime(0)
    this.revision++
    if (next === 4) this.createAnimation()
    if (next >= 5) {
      this.startWorker()
      if (fromDimensions) {
        if (this.reducedMotion) { this.state.progress = 1; this.state.simulationMix = 1 }
        else this.transition = gsap.timeline()
          .to(this.state, { progress: 1, duration: previousProgress < 1 ? 0.6 : 0, ease: 'power2.inOut' })
          .to(this.state, { simulationMix: 1, duration: 2.4, ease: 'power2.inOut' })
      }
    }
  }

  private createAnimation() {
    this.animation = gsap.timeline({ paused: true, onComplete: () => this.callbacks.onComplete() })
      .to(this.state, { progress: 1, duration: 4, delay: 0.9, ease: 'power2.inOut' })
  }

  private syncMeasurements() {
    this.state.observations = this.measurements.positions
    this.state.measurementPosition = this.measurements.position
    this.state.measurementAge = this.measurements.age
    this.state.measurementCount = this.measurements.count
  }

  private startWorker() {
    const worker = new Worker(new URL('../physics/simulation.worker.ts', import.meta.url), { type: 'module' })
    this.worker = worker
    worker.onerror = () => {
      if (this.worker !== worker || this.scene < 5) return
      this.busy = true; this.callbacks.onSimulationError()
    }
    worker.onmessage = (event: MessageEvent<{ density: Float32Array; time: number; generation: number }>) => {
      if (this.worker !== worker || this.scene < 5 || event.data.generation !== this.generation) return
      this.busy = false
      this.state.field = event.data.density
      this.state.time = event.data.time
      this.callbacks.onTime(this.state.time)
      if (stepsToLimit(this.state.time, this.endTime) === 0) this.callbacks.onComplete()
    }
    this.resetWorker()
  }

  private resetWorker() {
    this.generation++; this.busy = true; this.lastStep = 0
    this.worker?.postMessage({ type: 'reset', generation: this.generation, slitWidth: this.state.slitWidth, potential: this.scene === 6 ? this.state.potential : undefined })
  }

  setCamera(camera: Camera) {
    this.state.camera = camera; this.revision++
  }

  setEndTime(value: number) {
    this.endTime = normalizeEndTime(value)
    if (this.scene >= 5 && stepsToLimit(this.state.time, this.endTime) === 0) this.callbacks.onComplete()
  }

  setSlitWidth(value: number) {
    const width = normalizeSlitWidth(value)
    if (width === this.state.slitWidth) return
    this.state.slitWidth = width; this.revision++
    if (this.scene !== 5) return
    this.transition?.kill(); this.transition = null
    this.state.progress = 1; this.state.simulationMix = 1
    this.state.time = 0; this.state.field = null; this.callbacks.onTime(0)
    // Reuse the worker while dragging. Generations discard superseded results.
    this.resetWorker()
  }

  setPotential(value: Float32Array, editing = false) {
    if (value === this.state.potential && editing === this.editing) return
    this.state.potential = value; this.editing = editing; this.revision++
    if (this.scene !== 6) return
    this.state.time = 0; this.state.field = null; this.callbacks.onTime(0)
    if (editing) { this.generation++; this.busy = true }
    else this.resetWorker()
  }

  reset() {
    this.state.time = 0; this.state.samples = []
    this.measurements.reset(); this.syncMeasurements()
    this.callbacks.onTime(0)
    this.revision++
    if (this.scene === 2) this.state.progress = this.reducedMotion ? 1 : 0
    if (this.scene === 3) { this.state.progress = 1; this.state.densityMix = 0 }
    if (this.scene === 4) {
      this.state.progress = 0; this.animation?.restart().pause()
    }
    if (this.scene >= 5) {
      this.transition?.kill(); this.transition = null; this.state.progress = 1; this.state.simulationMix = 1
      this.state.field = null
      // Recreate the worker so reset also recovers from a failed worker.
      this.worker?.terminate(); this.startWorker()
    }
  }

  toggleDensity(density: boolean) {
    if (this.scene !== 2) return
    gsap.to(this.state, { densityMix: density ? 1 : 0, duration: this.reducedMotion ? 0 : 1.1, ease: 'power2.inOut', overwrite: 'auto' })
  }

  tick(dt: number, now: number, running: boolean, samples: number[]) {
    this.state.samples = samples
    if (running) {
      this.animation?.resume()
      if (this.scene === 0 || this.scene === 3) this.state.time += dt
      if (this.scene === 1 || this.scene === 2) {
        this.measurements.advance(dt, this.scene === 2)
        this.syncMeasurements()
        if (this.scene === 2 && !this.reducedMotion) this.state.progress = Math.min(1, Math.max(0, (this.measurements.elapsed - 2) / 4))
      }
      // Finish the layout transition before beginning physical propagation.
      if (this.scene >= 5 && !this.editing && this.state.simulationMix === 1 && !this.busy && stepsToLimit(this.state.time, this.endTime) > 0 && now - this.lastStep > 32) {
        this.lastStep = now; this.busy = true
        this.worker?.postMessage({ type: 'step', count: stepsToLimit(this.state.time, this.endTime), endTime: this.endTime, generation: this.generation })
      }
    } else this.animation?.pause()
    if (this.scene === 3 && this.state.time >= 16) { this.state.time = 16; this.callbacks.onComplete() }
    if (now - this.lastReport > 100 && this.scene < 5) {
      this.lastReport = now
      this.callbacks.onTime(this.scene === 3 ? this.state.time * 0.15 : this.state.time)
    }
  }

  destroy() {
    this.worker?.terminate(); this.animation?.kill(); this.transition?.kill(); gsap.killTweensOf(this.state)
  }
}
