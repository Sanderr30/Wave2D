import { useEffect, useMemo, useRef, useState } from 'react'
import { Application, Graphics, Text } from '../graphics'
import { useAtomic, useCopy } from '../content/i18n'
import { orbitalCloud, tetrahedron } from './physics'
import type { Vector3 } from './physics'
import type { AtomicState } from './useAtomicLecture'

export function AtomicCanvas({ state }: { state: AtomicState }) {
  const copy = useAtomic(), en = useCopy()
  const host = useRef<HTMLDivElement>(null), current = useRef(state)
  current.current = state
  const camera = useRef({ yaw: .5, elevation: .3 }), drag = useRef<[number, number] | null>(null)
  const cloud = useMemo(() => state.scene === 5 ? orbitalCloud(state.qn.n, state.qn.l, state.qn.m) : [], [state.scene, state.qn.n, state.qn.l, state.qn.m])
  const points = useRef(cloud); points.current = cloud
  const [failed, setFailed] = useState(false)
  useEffect(() => { camera.current = { yaw: .5, elevation: .3 } }, [state.reset])
  useEffect(() => {
    const app = new Application()
    let disposed = false, ready = false, lastDraw = ''
    const resize = new ResizeObserver(() => { if (ready && host.current) app.renderer.resize(host.current.clientWidth, host.current.clientHeight) })
    async function start() {
      try {
        await app.init({ backgroundAlpha: 0, antialias: true, autoDensity: true, resolution: Math.min(devicePixelRatio, 2) })
        if (disposed) { app.destroy(true); return }
        const g = new Graphics()
        const labels = Array.from({ length: 5 }, (_, i) => new Text({ text: i === 0 ? 'C' : 'H', style: { fontFamily: 'IBM Plex Sans Variable, sans-serif', fontSize: 15, fill: 0xf4f4f4 } }))
        app.stage.addChild(g, ...labels)
        host.current!.appendChild(app.canvas); app.canvas.setAttribute('aria-hidden', 'true')
        app.renderer.resize(host.current!.clientWidth, host.current!.clientHeight)
        resize.observe(host.current!); ready = true; app.ticker.maxFPS = 60
        app.ticker.add(() => {
          const s = current.current, w = app.screen.width, h = app.screen.height
          const { yaw, elevation } = camera.current
          const signature = `${w},${h},${s.scene},${s.time},${s.qn.n},${s.qn.l},${s.qn.m},${yaw},${elevation},${s.lobes}`
          if (signature === lastDraw) return
          lastDraw = signature
          const scale = s.scene === 5 ? Math.min(w * .35, h * .43) / (s.qn.n ** 2 * 3.5) : Math.min(w * .36, h * .43) / (s.scene === 9 ? 3.4 : 2.4)
          const project = ([x, y, z]: Vector3): [number, number] => {
            const xx = x * Math.cos(yaw) - y * Math.sin(yaw), yy = x * Math.sin(yaw) + y * Math.cos(yaw)
            return [w / 2 + xx * scale, h / 2 + (yy * Math.sin(elevation) - z * Math.cos(elevation)) * scale]
          }
          const line = (a: Vector3, b: Vector3, color: number, alpha = 1, width = 1) => { g.moveTo(...project(a)).lineTo(...project(b)).stroke({ color, alpha, width }) }
          g.clear(); labels.forEach(label => { label.visible = false })
          if (s.scene === 5) {
            const extent = s.qn.n ** 2 * 3.1
            for (const v of [[extent, 0, 0], [0, extent, 0], [0, 0, extent]] as Vector3[]) line(v.map(x => -x) as Vector3, v, 0xa8a8a8, .12)
            for (const point of points.current) g.circle(...project(point), Math.min(1.65, Math.max(.9, w / 750))).fill({ color: 0x93b5d0, alpha: .32 })
            g.circle(w / 2, h / 2, 2).fill(0xc4b18b)
            return
          }
          const lobe = (axis: Vector3, origin: Vector3, size: number, color: number, alpha: number) => {
            if (alpha <= .001) return
            const seed: Vector3 = Math.abs(axis[2]) < .9 ? [0, 0, 1] : [0, 1, 0]
            const u: Vector3 = [axis[1] * seed[2] - axis[2] * seed[1], axis[2] * seed[0] - axis[0] * seed[2], axis[0] * seed[1] - axis[1] * seed[0]]
            const norm = Math.hypot(...u); u.forEach((x, i) => { u[i] = x / norm })
            const v: Vector3 = [axis[1] * u[2] - axis[2] * u[1], axis[2] * u[0] - axis[0] * u[2], axis[0] * u[1] - axis[1] * u[0]]
            const surface = (theta: number, phi: number): Vector3 => {
              const r = size * Math.sqrt(Math.max(0, Math.cos(theta)))
              return axis.map((a, i) => origin[i] + r * (a * Math.cos(theta) + .48 * Math.sin(theta) * (u[i] * Math.cos(phi) + v[i] * Math.sin(phi)))) as Vector3
            }
            for (let j = 0; j < 16; j++) {
              const coords: number[] = []
              for (let i = 0; i <= 24; i++) coords.push(...project(surface(i / 24 * Math.PI / 2, j / 16 * Math.PI * 2)))
              g.poly(coords).stroke({ color, width: .8, alpha: alpha * .35 })
            }
            for (let j = 1; j <= 8; j++) {
              const coords: number[] = []
              for (let i = 0; i <= 32; i++) coords.push(...project(surface(j / 9 * Math.PI / 2, i / 32 * Math.PI * 2)))
              g.poly(coords).fill({ color, alpha: alpha * .018 }).stroke({ color, width: .6, alpha: alpha * .18 })
            }
          }
          const mix = Math.min(1, s.time / 6)
          if (s.scene === 9) {
            const o: Vector3 = [-2.5, 0, 0]
            for (let plane = 0; plane < 3; plane++) {
              const coords: number[] = []
              for (let i = 0; i <= 64; i++) { const a = i / 64 * 2 * Math.PI, v: Vector3 = [...o]; v[plane] += Math.cos(a) * .45; v[(plane + 1) % 3] += Math.sin(a) * .45; coords.push(...project(v)) }
              g.poly(coords).stroke({ color: 0xc4b18b, alpha: 1 - mix, width: 1.2 })
            }
            ;([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vector3[]).forEach((axis, i) => {
              const origin: Vector3 = [-.9 + i * 1.7, 0, 0]
              lobe(axis, origin, .8, 0x93b5d0, 1 - mix)
              lobe(axis.map(x => -x) as Vector3, origin, .8, 0xc4b18b, 1 - mix)
            })
            for (const axis of tetrahedron) { lobe(axis, [0, 0, 0], 1.8, 0x90bdb2, mix); lobe(axis.map(x => -x) as Vector3, [0, 0, 0], .4, 0xc4b18b, mix * .5) }
            g.circle(w / 2, h / 2, 3).fill({ color: 0xe0e0e0, alpha: mix })
          } else {
            const ordered = tetrahedron.map((axis, i) => ({ axis, i, depth: axis[0] * Math.sin(yaw) + axis[1] * Math.cos(yaw) })).sort((a, b) => a.depth - b.depth)
            for (const { axis, i } of ordered) {
              const distance = 3.8 - mix * 1.95, pos = axis.map(x => x * distance) as Vector3
              if (s.lobes) lobe(axis, [0, 0, 0], 1.55, 0x90bdb2, .7)
              line([0, 0, 0], axis.map(x => x * 1.85) as Vector3, 0xb4c9c2, Math.max(0, (mix - .5) * 2), 3)
              const p = project(pos)
              g.circle(...p, 13).fill(0x303030).stroke({ color: 0xa8a8a8, width: 1 })
              labels[i + 1].visible = true; labels[i + 1].position.set(p[0] - 5, p[1] - 10)
            }
            g.circle(w / 2, h / 2, 17).fill(0x262626).stroke({ color: 0xc4b18b, width: 1.5 })
            labels[0].visible = true; labels[0].position.set(w / 2 - 5, h / 2 - 10)
          }
        })
      } catch (error) { console.error(error); if (!disposed) setFailed(true) }
    }
    void start()
    return () => { disposed = true; resize.disconnect(); if (ready) { app.ticker.stop(); app.destroy(true, { children: true }) } }
  }, [])
  const end = (element: HTMLDivElement, pointerId: number) => { drag.current = null; if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId) }
  return <div className="atomic-canvas" ref={host} role="img" aria-label={copy.scenes[state.scene].accessible} onPointerDown={event => { if (event.button !== 0) return; drag.current = [event.clientX, event.clientY]; event.currentTarget.setPointerCapture(event.pointerId) }} onPointerMove={event => { if (!drag.current) return; camera.current.yaw += (event.clientX - drag.current[0]) * .008; camera.current.elevation = Math.max(-1.2, Math.min(1.2, camera.current.elevation + (event.clientY - drag.current[1]) * .008)); drag.current = [event.clientX, event.clientY] }} onPointerUp={event => end(event.currentTarget, event.pointerId)} onPointerCancel={event => end(event.currentTarget, event.pointerId)} onLostPointerCapture={() => { drag.current = null }}>
    {failed && <p role="alert">{en.error}</p>}<span className="atomic-canvas-caption">{state.scene === 5 ? copy.probability : copy.rotate}</span>
  </div>
}
