import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Application } from '../graphics'
import { gsap } from 'gsap'
import { Drawing } from '../scenes/drawing'
import { SceneRuntime } from '../scenes/SceneRuntime'
import { createSceneTransition } from '../scenes/transitions'
import type { StageProps } from '../scenes/Stage'
import { getLanguage } from '../content/i18n'

export function usePixiStage(host: RefObject<HTMLDivElement | null>, props: StageProps) {
  const current = useRef(props)
  current.current = props
  const runtimeRef = useRef<SceneRuntime | null>(null)
  const sceneTransition = useRef<gsap.core.Timeline | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'simulation-error'>('loading')

  useEffect(() => {
    let disposed = false, ready = false
    let drawing: Drawing | null = null
    const app = new Application()
    const runtime = new SceneRuntime({
      onTime: time => { if (!disposed && current.current.scene === runtime.scene) current.current.onTime(time) },
      onComplete: () => { if (current.current.scene === runtime.scene) current.current.onComplete() },
      onSimulationError: () => { if (!disposed) setStatus('simulation-error') },
    })
    runtimeRef.current = runtime
    // Only rebuild geometry when the field, an animation, or the viewport changes.
    let lastDraw = ''
    let lastSamples: number[] | null = null
    let lastObservations: number[] | null = null
    let lastField: Float32Array | null = null
    const resize = new ResizeObserver(() => {
      if (ready && host.current) app.renderer.resize(host.current.clientWidth, host.current.clientHeight)
    })

    async function init() {
      try {
        await app.init({ backgroundAlpha: 0, antialias: true, resolution: Math.min(window.devicePixelRatio, 2), autoDensity: true, preference: 'webgl' })
        if (disposed) { app.destroy(true); return }
        drawing = new Drawing()
        app.stage.addChild(drawing.container)
        host.current!.appendChild(app.canvas)
        app.canvas.setAttribute('aria-hidden', 'true')
        app.renderer.resize(host.current!.clientWidth, host.current!.clientHeight)
        app.ticker.maxFPS = 60
        resize.observe(host.current!)
        ready = true; setStatus('ready')
        if (current.current.potential) runtime.setPotential(current.current.potential, current.current.editing)
        if (current.current.camera) runtime.setCamera(current.current.camera)
        if (current.current.endTime !== undefined) runtime.setEndTime(current.current.endTime)
        runtime.setSlitWidth(current.current.slitWidth)
        runtime.setScene(current.current.scene)
        runtime.toggleDensity(current.current.density)
        app.ticker.add(ticker => {
          if (disposed) return
          const options = current.current
          runtime.tick(Math.min(ticker.deltaMS / 1000, 0.05), performance.now(), options.running && runtime.scene === options.scene, options.samples)
          const { width, height } = app.screen
          const state = runtime.state
          const signature = `${getLanguage()},${runtime.scene},${runtime.revision},${width},${height},${state.time},${state.progress},${state.densityMix},${state.simulationMix},${state.measurementAge}`
          if (lastDraw !== signature || lastSamples !== state.samples || lastObservations !== state.observations || lastField !== state.field) {
            drawing?.draw(runtime.scene, width, height, state)
            lastDraw = signature; lastSamples = state.samples; lastObservations = state.observations; lastField = state.field
          }
        })
      } catch (error) {
        console.error(error)
        if (!disposed) setStatus('error')
      }
    }
    void init()
    return () => {
      disposed = true; runtimeRef.current = null
      sceneTransition.current?.kill()
      resize.disconnect(); runtime.destroy()
      if (ready) { app.ticker.stop(); drawing?.destroy(); app.destroy(true) }
    }
  }, [host])

  useEffect(() => {
    const runtime = runtimeRef.current
    // Defer the initial scene until Pixi is ready. Later changes keep one canvas.
    if (runtime && (status === 'ready' || status === 'simulation-error')) {
      const changed = runtime.scene !== props.scene
      if (!changed) {
        if (host.current?.parentElement) gsap.set(host.current.parentElement, { clearProps: 'filter,opacity' })
        return
      }
      const target = host.current?.parentElement ?? null
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      sceneTransition.current?.kill()
      const commit = () => {
        runtime.setScene(current.current.scene)
        runtime.toggleDensity(current.current.density)
        if (status === 'simulation-error') setStatus('ready')
      }
      sceneTransition.current = createSceneTransition(target, runtime.scene, props.scene, reducedMotion, commit)
    }
    return () => { sceneTransition.current?.kill() }
  }, [props.scene, status, host])
  useEffect(() => { runtimeRef.current?.reset(); if (status === 'simulation-error') setStatus('ready') }, [props.reset])
  useEffect(() => { runtimeRef.current?.toggleDensity(props.density) }, [props.density])
  useEffect(() => { runtimeRef.current?.setSlitWidth(props.slitWidth) }, [props.slitWidth])
  useEffect(() => { if (props.potential) runtimeRef.current?.setPotential(props.potential, props.editing) }, [props.potential, props.editing])
  useEffect(() => { if (props.camera) runtimeRef.current?.setCamera(props.camera) }, [props.camera])
  useEffect(() => { if (props.endTime !== undefined) runtimeRef.current?.setEndTime(props.endTime) }, [props.endTime])
  return status
}
