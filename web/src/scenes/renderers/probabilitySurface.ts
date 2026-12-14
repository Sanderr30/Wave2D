import { defaultCamera } from '../projection'
import { config } from '../../physics/doubleSlit'
import type { Layers, Point, VisualState } from '../types'
import { colors, path, planeProjection } from './primitives'
import { transitionDensity } from './fieldSampling'

function densityColor(density: number) {
  const v = Math.min(1, Math.pow(Math.max(0, density), 0.48))
  const r = Math.round(24 + 177 * v ** 1.2)
  const g = Math.round(28 + 187 * v)
  const b = Math.round(30 + 185 * v ** 0.85)
  return (r << 16) | (g << 8) | b
}

function drawBarrier(layers: Layers, project: (x: number, y: number, z?: number) => Point, opacity: number, slitWidth: number) {
  const half = config.barrierWidth / 2
  const s = config.slitSeparation / 2, sw = slitWidth / 2
  for (const [a, b] of [[-4, -s - sw], [-s + sw, s - sw], [s + sw, 4]]) {
    layers.details.poly([...project(-half, a), ...project(half, a), ...project(half, b), ...project(-half, b)])
      .fill({ color: 0x9facbf, alpha: opacity * 0.7 })
    path(layers.details, [project(-half, a), project(-half, b)], 0xd5e2f5, 1, opacity * 0.6)
  }
}

export function drawProbabilitySurface(layers: Layers, scene: 4 | 5 | 6, w: number, h: number, state: VisualState) {
  const p = state.progress
  const mix = scene >= 5 ? state.simulationMix : 0
  const project = planeProjection(w, h, p, { yaw: state.camera.yaw * mix, elevation: defaultCamera.elevation + (state.camera.elevation - defaultCamera.elevation) * mix })
  const densityAt = (x: number, y: number) => transitionDensity(x, y, mix, scene >= 5 ? state.field : null)
  for (let y = -4; y <= 4; y++) path(layers.grid, [project(-6, y), project(6, y)], colors.muted, 1, 0.22 + p * 0.2)
  for (let x = -6; x <= 6; x++) path(layers.grid, [project(x, -4), project(x, 4)], colors.muted, 1, 0.42 * p)

  // Density on the floor remains visible below the raised graph.
  const dx = 0.125, dy = 0.125
  for (let j = -32; j < 32; j++) for (let i = 0; i < 96; i++) {
    const x = -6 + i * dx, y = j * dy
    const d = densityAt(x + dx / 2, y + dy / 2)
    if (d < 0.002) continue
    layers.fill.poly([...project(x, y), ...project(x + dx, y), ...project(x + dx, y + dy), ...project(x, y + dy)])
      .fill({ color: densityColor(d), alpha: Math.min(0.75, Math.pow(d, 0.45) * p * 0.7) })
  }

  // The numerical surface is the same density field as the floor, raised in z.
  // Height is LINEAR in |ψ|², with a fixed scale; color uses gamma for weak fringes.
  const height = h * (0.205 * (1 - p * 0.62) + 0.07 * mix)
  if (mix > 0) {
    for (let j = -24; j < 24; j++) for (let i = 0; i < 96; i++) {
      const x = -6 + i / 8, y = j / 6
      const a = densityAt(x, y), b = densityAt(x + 0.125, y)
      const c = densityAt(x + 0.125, y + 1 / 6), d = densityAt(x, y + 1 / 6)
      const average = (a + b + c + d) / 4
      if (average < 0.003) continue
      layers.glow.poly([...project(x, y, a * height), ...project(x + 0.125, y, b * height), ...project(x + 0.125, y + 1 / 6, c * height), ...project(x, y + 1 / 6, d * height)])
        .fill({ color: densityColor(average), alpha: mix * 0.32 })
    }
  }

  function drawRows(rowCount: number, yRange: number, opacity: number) {
    if (opacity === 0) return
    for (let j = 0; j <= rowCount; j++) {
      const y = -yRange + j / rowCount * 2 * yRange
      const points: Point[] = []
      for (let i = 0; i <= 240; i++) {
        const x = -6 + i / 20
        points.push(project(x, y, densityAt(x, y) * height))
      }
      const isCenter = j === rowCount / 2
      path(layers.lines, points, isCenter ? colors.cyan : colors.blue, isCenter ? 2 : 1, opacity * (isCenter ? 1 - mix * 0.2 : p * (0.25 + mix * 0.18)))
    }
  }
  drawRows(12, 3, 1 - mix)
  drawRows(32, 4, mix)
  if (mix > 0) {
    // Cross-lines make the height readable when the wave diffracts into fringes.
    for (let i = 0; i <= 48; i++) {
      const x = -6 + i / 4
      const points: Point[] = []
      for (let j = 0; j <= 96; j++) {
        const y = -4 + j / 12
        points.push(project(x, y, densityAt(x, y) * height))
      }
      path(layers.lines, points, colors.cyan, 0.8, mix * 0.16)
    }
    if (scene === 5) drawBarrier(layers, project, mix, state.slitWidth)
    else {
      // Merge adjacent painted cells into strips to keep drawing responsive.
      const dx = config.width / config.nx, dy = config.height / config.ny
      for (let j = 0; j < config.ny; j++) {
        for (let i = 0; i < config.nx; i++) {
          if (!state.potential[j * config.nx + i]) continue
          const start = i
          while (i + 1 < config.nx && state.potential[j * config.nx + i + 1]) i++
          const x = -6 + (start - 0.5) * dx, end = -6 + (i + 0.5) * dx, y = -4 + (j - 0.5) * dy
          layers.details.poly([...project(x, y), ...project(end, y), ...project(end, y + dy), ...project(x, y + dy)]).fill({ color: 0xc4b18b, alpha: 0.72 })
        }
      }
    }
  }
  const end = project(6, 0)
  layers.xLabel.position.set(end[0] + 18, end[1] - 10)
  const yEnd = project(0, 4)
  layers.yLabel.position.set(yEnd[0] - 7, yEnd[1] + 13)
  layers.yLabel.alpha = p; layers.yLabel.visible = true
}
