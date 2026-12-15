import { useEffect, useRef, useState } from 'react'
import { Application, startScene, Graphics } from '../graphics'
import { field, radians, pulseField, throughAnalyzer } from './physics'
import { usePolarization, useCopy } from '../content/i18n'

export interface WaveSettings { scene: number; running: boolean; reset: number; angle: number; phase: number; ratio: number; duration: number }
export function WaveStage(props: WaveSettings) {
  const copy = usePolarization(), en = useCopy()
  const host = useRef<HTMLDivElement>(null)
  const current = useRef(props)
  current.current = props
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const app = new Application()
    let stop: (() => void) | undefined
    let disposed = false, lastDraw = '', time = 0, reset = -1
    async function start() {
      try {
        await app.init({ autoStart: false, backgroundAlpha: 0, antialias: true, autoDensity: true, resolution: Math.min(devicePixelRatio, 2) })
        if (disposed) { app.destroy(true); return }
        const g = new Graphics()
        app.stage.addChild(g)
        const embedded = !!host.current?.closest('.embedded-scene')
        stop = startScene(app, host.current!, (ticker, invalidated) => {
          const p = current.current
          if (p.reset !== reset) { time = 0; reset = p.reset }
          if (p.running) time += Math.min(ticker.deltaMS / 1000, .05)
          const w = app.screen.width, h = app.screen.height
          const signature = [time, p.scene, p.duration, p.angle, p.phase, p.ratio].join(',')
          if (!invalidated && signature === lastDraw) return false
          lastDraw = signature
          // On portrait slides stack the projections so the end view has a readable scale.
          const stacked = p.scene !== 0 && h >= 192 && w < h * 1.65 && embedded
          host.current?.toggleAttribute('data-stacked', stacked)
          const wide = stacked || p.scene === 0
          const length = w * (wide ? .79 : .65), startX = w * (wide ? .08 : .06)
          const cy = h * (stacked ? .225 : .53)
          const amplitude = Math.min(w * (wide ? .113 : 82 / 1050), h * (stacked ? .104 : 82 / 390))
          const scale = amplitude / 82
          const project = (z: number, x: number, y: number): [number, number] => [startX + z * length + x * amplitude * .5, cy - z * 35 * scale - y * amplitude + x * amplitude * .28]
          const line = (a: [number, number], b: [number, number], color: number, alpha = 1, width = 1) => { g.moveTo(...a).lineTo(...b).stroke({ color, alpha, width }) }
          g.clear()
          for (let z = 0; z <= 1.001; z += .1) {
            line(project(z, -1.2, -1.2), project(z, 1.2, -1.2), 0x9698aa, .09)
            line(project(z, -1.2, -1.2), project(z, -1.2, 1.2), 0x9698aa, .07)
          }
          line(project(0, 0, 0), project(1.08, 0, 0), 0x9698aa, .4)
          const component = (z: number): [number, number] => {
            const ph = time * 2.3 - z * Math.PI * 9
            if (p.scene === 0) {
              return [0, pulseField(z, time, p.duration).value]
            }
            if (p.scene === 2) {
              if (z < .52) return [Math.cos(ph), 0]
              return throughAnalyzer(ph, p.angle)
            }
            return field(ph, p.scene === 1 ? p.angle : 0, p.scene === 4 ? p.ratio : 0, p.phase)
          }
          for (let i = 0; i <= 64; i++) {
            const z = i / 64, [x, y] = component(z)
            line(project(z, 0, 0), project(z, x, y), p.scene === 2 && z > .52 ? 0xa8cd77 : 0xff729c, .35, 1.2)
          }
          for (let i = 0; i <= 320; i++) {
            const z = i / 320, [x, y] = component(z), point = project(z, x, y)
            if (i === 0 || (p.scene === 2 && i === 167)) g.moveTo(...point)
            else g.lineTo(...point)
            if (p.scene === 2 && i === 166) g.stroke({ color: 0xff729c, width: 2.5 })
          }
          g.stroke({ color: p.scene === 2 ? 0xa8cd77 : 0xff729c, width: 2.5 })
          if (p.scene === 2) {
            // The oblique projection shears the circle. Use the same plane
            // for the rim, transmission axis and transverse electric field.
            const a = radians(p.angle)
            for (let i = 0; i < 96; i++) {
              const theta = i * Math.PI / 48
              const rim = project(.52, 1.3 * Math.cos(theta), 1.3 * Math.sin(theta))
              if (i === 0) g.moveTo(...rim)
              else g.lineTo(...rim)
            }
            g.closePath().fill({ color: 0xff729c, alpha: .045 }).stroke({ color: 0xff729c, alpha: .35, width: 1 })
            line(project(.52, -Math.cos(a) * 1.2, -Math.sin(a) * 1.2), project(.52, Math.cos(a) * 1.2, Math.sin(a) * 1.2), 0xc0ced6, .8, 2)
          }
          if (p.scene !== 0) {
            const cx = w * (stacked ? .5 : .87), ey = h * (stacked ? .71 : .49)
            const r = stacked ? Math.min(h * .14, w * .23) : Math.min(amplitude, w * .085)
            g.circle(cx, ey, r * 1.15).stroke({ color: 0x9698aa, alpha: .15 })
            line([cx - r * 1.3, ey], [cx + r * 1.3, ey], 0x9698aa, .2)
            line([cx, ey - r * 1.3], [cx, ey + r * 1.3], 0x9698aa, .2)
            const endField = (ph: number): [number, number] => {
              if (p.scene === 2) return throughAnalyzer(ph, p.angle)
              return field(ph, p.scene === 1 ? p.angle : 0, p.scene === 4 ? p.ratio : 0, p.phase)
            }
            for (let i = 0; i <= 128; i++) {
              const [x, y] = endField(i / 128 * Math.PI * 2)
              if (i === 0) g.moveTo(cx + x * r, ey - y * r)
              else g.lineTo(cx + x * r, ey - y * r)
            }
            g.stroke({ color: 0xa8cd77, alpha: .55, width: 1.5 })
            const [x, y] = component(1)
            line([cx, ey], [cx + x * r, ey - y * r], 0xa8cd77, 1, 2)
            g.circle(cx + x * r, ey - y * r, 4).fill(0xd2ef96)
          }
          return true
        })
      } catch (error) { console.error(error); if (!disposed) setFailed(true) }
    }
    void start()
    return () => { disposed = true; if (stop) { stop(); app.destroy(true, { children: true }) } }
  }, [])
  return <div className="polar-wave" ref={host} role="img" aria-label={copy.scenes[props.scene].accessible}>{failed && <p role="alert">{en.error}</p>}<span className="wave-axis-label">{copy.propagation}</span>{props.scene !== 0 && <span className="wave-end-label">{copy.endOn}</span>}</div>
}
