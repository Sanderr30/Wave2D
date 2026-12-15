import { defaultCamera } from '../projection'
import { config } from '../../physics/doubleSlit'
import type { Layers, Point, VisualState } from '../types'
import { colors, path, planeProjection } from './primitives'
import { densitySurface } from '../quantumProjection'
import { initialPeak, transitionDensity } from './fieldSampling'

function densityColor(density: number) {
  // Contrast for weak fringes without saturating at the *initial* peak.
  const v = Math.sqrt(density / (density + 0.55))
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
  const camera = { yaw: state.camera.yaw * mix, elevation: defaultCamera.elevation + (state.camera.elevation - defaultCamera.elevation) * mix }
  const project = planeProjection(w, h, p, camera)
  const { nx, ny, width, height: span } = config
  const field = mix === 1 && p === 1 ? state.field : null
  const rise = 0.32
  const mesh = field ? densitySurface(w, h, camera, field, rise) : null
  const densityAt = (x: number, y: number) => transitionDensity(x, y, mix, scene >= 5 ? state.field : null)
  for (let y = -4; y <= 4; y++) path(layers.grid, [project(-6, y), project(6, y)], colors.muted, 1, 0.22 + p * 0.2)
  for (let x = -6; x <= 6; x++) path(layers.grid, [project(x, -4), project(x, 4)], colors.muted, 1, 0.42 * p)

  // A floor tile averages a 2×2 block of samples. Centring tiles on the
  // samples (rather than the gaps) keeps crests in register with the surface.
  const dx = width / nx, dy = span / ny
  for (let j = 0; j < ny; j += 2) for (let i = 0; i < nx; i += 2) {
    const x = -width / 2 + (i - 0.5) * dx, y = -span / 2 + (j - 0.5) * dy
    const k = j * nx + i
    const d = field
      ? (field[k] + field[k + 1] + field[k + nx] + field[k + nx + 1]) / (4 * initialPeak)
      : densityAt(x + dx, y + dy)
    if (d < 0.002) continue
    layers.fill.poly([...project(x, y), ...project(x + 2 * dx, y), ...project(x + 2 * dx, y + 2 * dy), ...project(x, y + 2 * dy)])
      .fill({ color: densityColor(d), alpha: Math.min(0.75, Math.pow(d, 0.45) * p * 0.7) })
  }

  // Share the laboratory mesh, preserving every solver vertex in the lecture.
  // The transition uses densities relative to the initial Gaussian peak.
  const height = h * (0.205 * (1 - p * 0.62) * (1 - mix) + rise * initialPeak * mix) * (mesh?.scale ?? 1)
  if (mesh && mesh.scale < 1) {
    layers.label.text = '|ψ|²  × ' + mesh.scale.toPrecision(3)
    layers.label.style.fontSize = 14
    layers.label.position.set(12, 12)
    layers.label.visible = true
  }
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
      for (let i = 0; i <= config.nx; i++) {
        const x = -6 + i * config.width / config.nx
        points.push(project(x, y, densityAt(x, y) * height))
      }
      const isCenter = j === rowCount / 2
      path(layers.lines, points, isCenter ? colors.comparison : colors.trace, isCenter ? 2 : 1, opacity * (isCenter ? 1 - mix * 0.2 : p * (0.25 + mix * 0.18)))
    }
  }
  drawRows(12, 3, 1 - mix)
  if (mesh) {
    for (let j = 0; j < ny; j++) {
      const row = j * nx, center = j === ny / 2
      layers.lines.moveTo(mesh.x[row], mesh.y[row])
      for (let k = row + 1; k < row + nx; k++) layers.lines.lineTo(mesh.x[k], mesh.y[k])
      layers.lines.stroke({ color: center ? colors.comparison : colors.trace, width: center ? 2 : 1, alpha: center ? 0.8 : 0.22 })
    }
  } else drawRows(ny / 2, 4, mix)
  if (mix > 0) {
    // Cross-lines make the height readable when the wave diffracts into fringes.
    for (let i = 0; i <= config.nx; i += 4) {
      const x = -6 + i * config.width / config.nx
      const points: Point[] = []
      for (let j = 0; j <= config.ny; j++) {
        const y = -4 + j * config.height / config.ny
        points.push(project(x, y, densityAt(x, y) * height))
      }
      path(layers.lines, points, colors.comparison, 0.8, mix * 0.16)
    }
    if (scene === 5) drawBarrier(layers, project, mix, state.slitWidth)
    else {
      // Merge adjacent painted cells into strips to keep drawing responsive.
      for (let j = 0; j < config.ny; j++) {
        for (let i = 0; i < config.nx; i++) {
          if (!state.potential[j * config.nx + i]) continue
          const start = i
          while (i + 1 < config.nx && state.potential[j * config.nx + i + 1]) i++
          const x = -6 + (start - 0.5) * dx, end = -6 + (i + 0.5) * dx, y = -4 + (j - 0.5) * dy
          layers.details.poly([...project(x, y), ...project(end, y), ...project(end, y + dy), ...project(x, y + dy)]).fill({ color: 0xffa443, alpha: 0.72 })
        }
      }
    }
  }
  const end = project(6, 0)
  layers.xLabel.position.set(Math.min(w - 18, end[0] + 12), end[1] - 10)
  const yEnd = project(0, 4)
  layers.yLabel.position.set(Math.max(2, yEnd[0] - 7), yEnd[1] - 23)
  layers.yLabel.alpha = p; layers.yLabel.visible = true
}
